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
  type CellIndex,
  type GadgetId,
  type GameAction,
  type GameState,
  type PlacedShip,
  type PlayerSlot,
} from '@/game/engine';
import { ABILITIES } from '@/game/content/abilities';
import { readOutcome } from '@/game/content/achievements';
import { rewardFor } from '@/game/content/progression';
import { ELO_START, eloDelta } from '@/game/content/rating';
import { commitFleet, verifyCommitment } from '@/services/firebase/commitment';
import {
  applyMatchResult,
  publishLeaderboardEntry,
  readProfile,
} from '@/services/firebase/profile';
import {
  beat,
  closeLobby,
  createMatch,
  finishGame,
  joinMatch,
  loadOwnFleet,
  publishAction,
  publishResolution,
  revealFleet,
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

/**
 * Whether the opponent's published fleet matches the hash they committed to
 * before the first shot.
 *
 *   unknown  — the match is still running, or they have not revealed yet
 *   verified — their board was what they said it was, all game
 *   broken   — it was not. They resolved at least one shot dishonestly.
 */
export type Integrity = 'unknown' | 'verified' | 'broken';

export interface OnlineStore {
  phase: OnlinePhase;
  code: string | null;
  gameId: string | null;
  slot: PlayerSlot | null;
  opponentId: string | null;
  opponentName: string | null;
  /** Rating change from the last finished match, for the result screen. */
  eloDelta: number | null;
  /** Milliseconds since the opponent's last heartbeat; null when never seen. */
  opponentSeenAt: number | null;
  lobbies: OpenLobby[];
  busy: boolean;
  error: string | null;
  /** Result of checking the opponent's commitment once the match is over. */
  integrity: Integrity;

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

/**
 * Our own fleet and the salt behind our commitment.
 *
 * Held here rather than only in the engine state because the salt is not part
 * of the game — it exists solely to make the hash unguessable, and it has to
 * survive until the reveal at the very end.
 */
interface OwnSecret {
  fleet: PlacedShip[];
  mines: CellIndex[];
  decoys: CellIndex[];
  salt: string;
}
let ownSecret: OwnSecret | null = null;
/** Guards against revealing twice when both clients notice the end at once. */
let revealSent = false;

function reset(): void {
  for (const unsubscribe of subscriptions) unsubscribe();
  subscriptions = [];
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  entries = new Map();
  cursor = 0;
  appliedLocally = new Set();
  started = false;
  ownSecret = null;
  revealSent = false;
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
    drainLog();
    checkFinished();
  }

  function drainLog(): void {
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

      /*
       * Reconnect. After a reload nothing remembers that we placed a fleet —
       * the log only records that player N reported ready. Taken at face value
       * we would seat a phantom for ourselves and lose our own board, so the
       * real placement is substituted back in from our private document.
       */
      if (action.type === 'placeFleetHidden' && mine) {
        if (!ownSecret) return; // still loading; the next snapshot drains again
        useMatchStore.getState().applyFromLog(
          {
            type: 'placeFleet',
            player: slot,
            ships: ownSecret.fleet,
            mines: ownSecret.mines,
            decoys: ownSecret.decoys,
            gadgets: action.gadgets,
          },
          {},
        );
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

  /**
   * End of match: record the result and open our own board for inspection.
   *
   * This is the half of the commitment scheme that gives it teeth. Up to here
   * the hash was only a promise; publishing fleet and salt is what lets the
   * other side check that every "miss" we reported was really a miss.
   */
  function checkFinished(): void {
    const state = useMatchStore.getState().state;
    const { gameId, slot } = get();
    const session = useSessionStore.getState().user;

    if (!state || state.phase !== 'finished') return;
    if (!gameId || slot === null || !session || revealSent || !ownSecret) return;
    revealSent = true;

    // Both clients attempt this and the loser of the race is rejected by the
    // rules — harmless, the outcome written is identical either way.
    void finishGame(gameId, state.winner, state.endReason).catch(() => {});

    void revealFleet(
      gameId,
      session.uid,
      ownSecret.fleet,
      ownSecret.mines,
      ownSecret.decoys,
      ownSecret.salt,
    ).catch(() => set({ error: 'online.revealFailed' }));

    void bookMatch(state, slot, session.uid, session.displayName);
  }

  /**
   * Books the result onto both accounts' worth of public record: the profile
   * and the leaderboard row.
   *
   * Both clients run this for themselves — there is no server to do it once,
   * and each may only write its own documents anyway.
   */
  async function bookMatch(
    state: GameState,
    slot: PlayerSlot,
    uid: string,
    displayName: string,
  ): Promise<void> {
    const opponentId = get().opponentId;
    const outcome = readOutcome(state, slot);
    const reward = rewardFor(outcome);

    try {
      const [mine, theirs] = await Promise.all([
        readProfile(uid),
        opponentId ? readProfile(opponentId) : Promise.resolve(null),
      ]);
      if (!mine) return;

      const delta = eloDelta(
        mine.rating.elo,
        theirs?.rating.elo ?? ELO_START,
        outcome.won,
      );

      await applyMatchResult(uid, {
        won: outcome.won,
        coins: reward.coins,
        xp: reward.xp,
        eloDelta: delta,
        shotsFired: outcome.stats.shotsFired,
        hits: outcome.stats.hits,
        shipsSunk: outcome.stats.shipsSunk,
        shipsLost: outcome.shipsLost,
        perfect: outcome.perfect,
        turns: outcome.turns,
      });

      await publishLeaderboardEntry(uid, {
        displayName,
        elo: mine.rating.elo + delta,
        wins: mine.rating.wins + (outcome.won ? 1 : 0),
        losses: mine.rating.losses + (outcome.won ? 0 : 1),
      });

      set({ eloDelta: delta });
    } catch {
      // The match itself already stands; a failed sync is a reporting problem.
      set({ error: 'online.syncFailed' });
    }
  }

  /** Checks the opponent's revealed board against the hash they committed to. */
  async function verifyOpponent(game: GameDoc): Promise<void> {
    if (get().integrity !== 'unknown') return;

    const me = useSessionStore.getState().user?.uid;
    const opponentId = game.playerIds.find((id) => id !== me);
    if (!opponentId) return;

    const reveal = game.reveal?.[opponentId];
    const commitment = game.commitments?.[opponentId];
    if (!reveal || !commitment) return;

    const honest = await verifyCommitment(
      commitment,
      reveal.fleet,
      reveal.mines,
      reveal.decoys,
      reveal.salt,
    );
    set({ integrity: honest ? 'verified' : 'broken' });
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
        // Kept for the reveal at the end — the salt exists nowhere else.
        ownSecret = {
          fleet: action.ships,
          mines: action.mines,
          decoys: action.decoys,
          salt,
        };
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

    // Loaded before the log is streamed: on a reconnect, drainLog needs our own
    // fleet the moment it reaches our placement entry.
    ownSecret = await loadOwnFleet(gameId, session.uid)
      .then((doc) =>
        doc
          ? { fleet: doc.fleet, mines: doc.mines, decoys: doc.decoys, salt: doc.salt }
          : null,
      )
      .catch(() => null);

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

    // Fires as soon as their reveal lands, which may be after ours.
    void verifyOpponent(game);

    set({
      opponentId: opponentId ?? null,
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
    opponentId: null,
    opponentName: null,
    opponentSeenAt: null,
    eloDelta: null,
    lobbies: [],
    busy: false,
    error: null,
    integrity: 'unknown',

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
        opponentId: null,
        opponentName: null,
        opponentSeenAt: null,
        eloDelta: null,
        error: null,
        integrity: 'unknown',
      });
    },

    clearError() {
      set({ error: null });
    },
  };
});
