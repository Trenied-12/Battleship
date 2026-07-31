/**
 * Online match orchestration.
 *
 * Owns the Firestore subscriptions and decides, for every entry in the action
 * log, whether this client may apply it yet. The engine stays where it is; this
 * store only decides *when* it is fed and *with whose answer*.
 *
 * ── Who resolves what ────────────────────────────────────────────────────────
 * The client that owns the targeted board resolves, because it is the only one
 * that can:
 *
 *   fire, radar, artillery, …  → the DEFENDER resolves, publishes an answer
 *   dive, smoke, repair        → the ACTOR resolves, answer travels inline
 *   placement, resignation     → nothing hidden, no answer needed
 *
 * A move against the enemy board therefore takes one round trip. That latency
 * is the protocol working, not a wart to optimise away: until the opponent's
 * client has looked at its own fleet, nobody in the world knows whether that
 * shot was a hit.
 */

import { create } from 'zustand';
import {
  applyAction,
  otherSlot,
  projectEffects,
  type GadgetId,
  type GameAction,
  type PlayerSlot,
} from '@/game/engine';
import { ABILITIES } from '@/game/content/abilities';
import { commitFleet } from '@/services/firebase/commitment';
import {
  beat,
  closeLobby,
  createMatch,
  joinMatch,
  publishAction,
  publishResolution,
  submitFleet as pushFleet,
  watchActions,
  watchGame,
  watchOpenLobbies,
  watchPresence,
  type Unsubscribe,
} from '@/services/firebase/match';
import type { ActionDoc, GameDoc, LobbyDoc } from '@/services/firebase/schema';
import { useMatchStore } from './matchStore';
import { useSessionStore } from './sessionStore';

export type OnlinePhase =
  | 'idle'
  /** Lobby screen: browsing, hosting or entering a code. */
  | 'lobby'
  /** Hosted a match, nobody has joined yet. */
  | 'waiting'
  /** Both seats taken; the match itself is running. */
  | 'playing'
  | 'error';

export interface OpenLobby extends LobbyDoc {
  code: string;
}

export interface OnlineStore {
  phase: OnlinePhase;
  code: string | null;
  gameId: string | null;
  slot: PlayerSlot | null;
  opponentName: string | null;
  /** Milliseconds since the opponent's last heartbeat; null when never seen. */
  opponentSeenAt: number | null;
  lobbies: OpenLobby[];
  busy: boolean;
  error: string | null;

  openLobby(): Promise<void>;
  host(gadgets: GadgetId[], listed: boolean): Promise<void>;
  join(code: string, gadgets: GadgetId[]): Promise<void>;
  leave(): Promise<void>;
  clearError(): void;
}

// ─────────────────────────────────────────────────────────────────────────────
// Module-level plumbing
//
// Subscriptions and the log cursor are not React state: re-rendering must never
// resubscribe, and the applier has to be able to run to completion without a
// render in between.
// ─────────────────────────────────────────────────────────────────────────────

let subscriptions: Unsubscribe[] = [];
let heartbeat: ReturnType<typeof setInterval> | null = null;

/** Log entries seen so far, by sequence number. */
let entries = new Map<number, ActionDoc>();
/** The next sequence number this client still has to apply. */
let cursor = 0;
/** Sequences this client already applied locally, so the echo is ignored. */
let appliedLocally = new Set<number>();
/** Our own loadout, kept for the placement action. */
let loadout: GadgetId[] = [];
let started = false;

function reset(): void {
  for (const unsubscribe of subscriptions) unsubscribe();
  subscriptions = [];
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  entries = new Map();
  cursor = 0;
  appliedLocally = new Set();
  started = false;
}

/** True when only the opponent's client can say what happened. */
function needsRemoteAnswer(action: GameAction): boolean {
  if (action.type === 'fire') return true;
  if (action.type !== 'useAbility') return false;
  return ABILITIES[action.ability].targeting !== 'ownShip';
}

/** The highest sequence number anybody has used so far. */
function highestSeq(): number {
  let highest = -1;
  for (const seq of entries.keys()) if (seq > highest) highest = seq;
  return highest;
}

export const useOnlineStore = create<OnlineStore>((set, get) => {
  /**
   * Walks the log from the cursor and applies everything that is complete.
   *
   * Strictly in order and never skipping: an out-of-order application would
   * put this client on a different timeline than the opponent, which is the one
   * failure mode the whole design exists to prevent.
   */
  function drain(): void {
    const { slot, gameId } = get();
    if (slot === null || !gameId) return;

    const session = useSessionStore.getState().user;
    if (!session) return;

    for (;;) {
      const entry = entries.get(cursor);
      if (!entry?.action) return; // gap, or an answer we index separately

      const action = entry.action;
      const mine = action.player === slot;

      // Our own placement and own-board abilities were applied the moment we
      // issued them; the echo carries no new information.
      if (appliedLocally.has(cursor)) {
        cursor += 1;
        continue;
      }

      if (mine && needsRemoteAnswer(action)) {
        // Waiting for the defender. The answer is a separate entry, because
        // the log is immutable and they cannot amend ours.
        const answer = findAnswer(cursor);
        if (!answer) return;
        useMatchStore.getState().applyFromLog(action, {
          resolution: answer.resolution ?? [],
          rngCursor: answer.rngCursor,
        });
        cursor += 1;
        continue;
      }

      if (!mine && needsRemoteAnswer(action)) {
        // We own the board being shot at, so we are the authority here.
        resolveForOpponent(cursor, action);
        cursor += 1;
        continue;
      }

      // Everything else applies as-is: hidden placement, resignation, and the
      // opponent's own-board abilities, whose answer rides along inline.
      useMatchStore.getState().applyFromLog(action, {
        trusted: !mine,
        ...(entry.resolution ? { resolution: entry.resolution, rngCursor: entry.rngCursor } : {}),
      });
      cursor += 1;
    }
  }

  function findAnswer(seq: number): ActionDoc | null {
    for (const entry of entries.values()) {
      if (entry.resolves === seq) return entry;
    }
    return null;
  }

  /** Resolves the opponent's move against our real fleet and publishes it. */
  function resolveForOpponent(seq: number, action: GameAction): void {
    const { gameId, slot } = get();
    const session = useSessionStore.getState().user;
    const state = useMatchStore.getState().state;
    if (!gameId || slot === null || !session || !state) return;

    const authoritative = applyAction(state, action, { trusted: true });
    if (!authoritative.ok) {
      // The opponent sent something our rules reject. Do not guess — say so.
      set({ error: 'online.desync' });
      return;
    }

    useMatchStore.getState().applyFromLog(action, { trusted: true });

    void publishResolution(
      gameId,
      Math.max(seq + 1, highestSeq() + 1),
      session.uid,
      seq,
      // Projected, so a decoy reaches them as a plain hit and armour stays secret.
      projectEffects(authoritative.resolution, action.player),
      authoritative.rngCursor,
    ).catch(() => set({ error: 'online.publishFailed' }));
  }

  /**
   * Everything the match store hands us on its way out.
   *
   * Placement is the interesting case: the real fleet goes to the player's
   * private document and is applied locally, while the log only ever learns
   * that somebody is ready, plus a hash to hold them to later.
   */
  function transport(action: GameAction): void {
    const { gameId, slot } = get();
    const session = useSessionStore.getState().user;
    const state = useMatchStore.getState().state;
    if (!gameId || slot === null || !session || !state) return;

    if (action.type === 'placeFleet') {
      // Placement seats are fixed, so both players can write simultaneously
      // without racing for the same sequence number.
      const seq = slot as number;
      appliedLocally.add(seq);
      useMatchStore.getState().applyFromLog(action, {});

      void (async () => {
        const { hash, salt } = await commitFleet(action.ships, action.mines, action.decoys);
        await pushFleet(
          gameId,
          session.uid,
          action.ships,
          action.mines,
          action.decoys,
          salt,
          hash,
        );
        await publishAction(gameId, seq, session.uid, {
          type: 'placeFleetHidden',
          player: slot,
          gadgets: action.gadgets,
          commitment: hash,
        });
      })().catch(() => set({ error: 'online.publishFailed' }));
      return;
    }

    const seq = Math.max(highestSeq() + 1, cursor);

    if (needsRemoteAnswer(action)) {
      // Nothing to apply yet — we genuinely do not know what happened.
      void publishAction(gameId, seq, session.uid, action).catch(() =>
        set({ error: 'online.publishFailed' }),
      );
      return;
    }

    // Our own board, our own answer: resolve now, publish the outcome with it.
    const resolved = applyAction(state, action, {});
    if (!resolved.ok) {
      useMatchStore.setState({ error: resolved.error ?? null, awaitingRemote: false });
      return;
    }

    appliedLocally.add(seq);
    useMatchStore.getState().applyFromLog(action, {});

    void publishAction(gameId, seq, session.uid, action, {
      resolution: projectEffects(resolved.resolution, otherSlot(slot)),
      rngCursor: resolved.rngCursor,
    }).catch(() => set({ error: 'online.publishFailed' }));
  }

  /** Wires up the subscriptions once both seats are known. */
  async function attach(gameId: string, slot: PlayerSlot): Promise<void> {
    const session = useSessionStore.getState().user;
    if (!session) return;

    subscriptions.push(
      await watchGame(gameId, (game) => {
        if (!game) return;
        onGame(game, gameId, slot);
      }),
    );

    subscriptions.push(
      await watchActions(gameId, (docs) => {
        for (const doc of docs) entries.set(doc.seq, doc);
        drain();
      }),
    );

    heartbeat = setInterval(() => void beat(gameId, session.uid), 20_000);
    void beat(gameId, session.uid);
  }

  /** Starts the engine once the second player has taken their seat. */
  function onGame(game: GameDoc, gameId: string, slot: PlayerSlot): void {
    const opponentId = game.playerIds.find((id) => id !== useSessionStore.getState().user?.uid);
    const opponent = opponentId ? game.players[opponentId] : undefined;

    set({
      opponentName: opponent?.displayName ?? null,
      phase: game.playerIds.length < 2 ? 'waiting' : 'playing',
    });

    if (game.playerIds.length < 2 || started) return;
    started = true;

    const ordered = [0, 1].map((wanted) => {
      const uid = game.playerIds.find((id) => game.players[id]?.slot === wanted);
      return {
        id: uid ?? `slot-${wanted}`,
        displayName: uid ? game.players[uid].displayName : '—',
      };
    }) as [{ id: string; displayName: string }, { id: string; displayName: string }];

    useMatchStore.getState().startOnline({
      gameId,
      seed: game.seed,
      viewer: slot,
      players: ordered,
      gadgets: loadout,
      transport,
    });

    if (opponentId) {
      void watchPresence(gameId, opponentId, (at) => set({ opponentSeenAt: at })).then((u) =>
        subscriptions.push(u),
      );
    }

    // Anything already in the log (a reconnect) replays from the start.
    drain();
  }

  return {
    phase: 'idle',
    code: null,
    gameId: null,
    slot: null,
    opponentName: null,
    opponentSeenAt: null,
    lobbies: [],
    busy: false,
    error: null,

    async openLobby() {
      const user = await useSessionStore.getState().connect();
      if (!user) {
        set({ phase: 'error', error: 'online.signInFailed' });
        return;
      }
      set({ phase: 'lobby', error: null });

      subscriptions.push(await watchOpenLobbies((lobbies) => set({ lobbies })));
    },

    async host(gadgets, listed) {
      const user = useSessionStore.getState().user;
      if (!user || get().busy) return;
      set({ busy: true, error: null });
      loadout = gadgets;

      try {
        const handle = await createMatch(user, { listed });
        set({
          busy: false,
          phase: 'waiting',
          code: handle.code,
          gameId: handle.gameId,
          slot: handle.slot,
        });
        await attach(handle.gameId, handle.slot);
      } catch {
        set({ busy: false, phase: 'error', error: 'online.hostFailed' });
      }
    },

    async join(code, gadgets) {
      const user = useSessionStore.getState().user;
      if (!user || get().busy) return;
      set({ busy: true, error: null });
      loadout = gadgets;

      const result = await joinMatch(code, user);
      if (!result.ok) {
        set({ busy: false, error: `online.join.${result.reason}` });
        return;
      }

      set({
        busy: false,
        phase: 'playing',
        code: result.handle.code,
        gameId: result.handle.gameId,
        slot: result.handle.slot,
      });
      await attach(result.handle.gameId, result.handle.slot);
    },

    async leave() {
      const { code, phase } = get();
      // A match nobody joined should not linger in the public list.
      if (code && phase === 'waiting') await closeLobby(code);

      reset();
      useMatchStore.getState().reset();
      set({
        phase: 'idle',
        code: null,
        gameId: null,
        slot: null,
        opponentName: null,
        opponentSeenAt: null,
        error: null,
      });
    },

    clearError() {
      set({ error: null });
    },
  };
});
