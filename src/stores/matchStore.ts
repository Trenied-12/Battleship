/**
 * Match orchestration.
 *
 * The store owns *when* things happen — the engine owns *what* happens. Every
 * rule question is delegated to `applyAction`; this file only sequences turns,
 * drives the AI, and turns the engine's effect stream into overlay animations.
 *
 * Keeping that split honest is what lets the same code drive an online match
 * and a replay later: swap where actions come from, change nothing else.
 */

import { create } from 'zustand';
import {
  applyAction,
  applyAll,
  autoPlaceFleet,
  autoPlaceLoadout,
  createGame,
  createRng,
  projectEffects,
  projectState,
  randomSeed,
  type AbilityId,
  type AbilityTarget,
  type ApplyOptions,
  type CellIndex,
  type Effect,
  type GadgetId,
  type GameAction,
  type GameState,
  type Orientation,
  type PlacedShip,
  type PlayerSlot,
} from '@/game/engine';
import { ABILITIES, checkAbility } from '@/game/content/abilities';
import type { ReplayEntry } from '@/game/replay';
import { playSfx, type SfxName } from '@/services/audio/sfx';
import { useUiStore } from './uiStore';
import { AI_PRESETS, chooseAction, type Difficulty } from '@/game/ai/opponent';
import type { AbilityContext } from '@/game/engine';

/** An effect being animated, with the identity React needs for exit transitions. */
export interface Overlay {
  id: number;
  effect: Effect;
  /** Which board it belongs to: the viewer's own or the enemy's. */
  board: 'own' | 'enemy';
}

const HUMAN: PlayerSlot = 0;
const AI: PlayerSlot = 1;

/** How long each effect stays on screen, and how far apart they fire. */
const EFFECT_TIMING: Partial<Record<Effect['kind'], { stagger: number; ttl: number }>> = {
  shot: { stagger: 190, ttl: 900 },
  mine: { stagger: 260, ttl: 1300 },
  shipSunk: { stagger: 240, ttl: 1800 },
  radar: { stagger: 0, ttl: 2200 },
  radarBlocked: { stagger: 0, ttl: 1600 },
  recon: { stagger: 0, ttl: 2400 },
  torpedoRun: { stagger: 0, ttl: 1500 },
  smoke: { stagger: 0, ttl: 1600 },
  dive: { stagger: 0, ttl: 1400 },
  repair: { stagger: 0, ttl: 1400 },
  weather: { stagger: 0, ttl: 2600 },
};
const DEFAULT_TIMING = { stagger: 120, ttl: 900 };

let overlayId = 0;
let aiTimer: ReturnType<typeof setTimeout> | null = null;

/** The starting position of a recorded match, rebuilt from its header. */
function replayGame(replay: {
  id: string;
  seed: number;
  players: [{ id: string; displayName: string }, { id: string; displayName: string }];
}): GameState {
  return createGame({
    id: replay.id,
    seed: replay.seed,
    players: [
      { id: replay.players[0].id, displayName: replay.players[0].displayName },
      { id: replay.players[1].id, displayName: replay.players[1].displayName },
    ],
  });
}

/**
 * Where actions go once the store has decided they are legal.
 *
 * Offline they are applied on the spot. Online they are handed to the transport
 * instead and come back through the action log — the round trip is what keeps
 * the two clients on one timeline, so short-circuiting it "for responsiveness"
 * would reintroduce exactly the divergence the log exists to prevent.
 */
export type Transport = (action: GameAction) => void;

export interface MatchStore {
  state: GameState | null;
  /** The slot the local human plays. Slot 1 is the AI in offline matches. */
  viewer: PlayerSlot;
  difficulty: Difficulty;
  /** Append-only — this is the replay and, later, the network payload. */
  actionLog: GameAction[];
  /**
   * The same log, plus the answer each action was resolved with.
   *
   * Online, an attack cannot be re-resolved after the fact — the enemy fleet
   * was never on this machine. Keeping the resolution alongside the action is
   * what makes a stored replay replayable at all, and it is exactly the same
   * pair the engine already accepts.
   */
  replayLog: ReplayEntry[];

  /**
   * Offline drives the AI, online waits for the other client, replay is driven
   * by the transport bar and accepts no input at all.
   */
  mode: 'offline' | 'online' | 'replay';
  /** Set while an online move is in flight and the board must not accept input. */
  awaitingRemote: boolean;
  transport: Transport | null;

  /** Playback position: how many actions of `replaySource` have been applied. */
  replayCursor: number;
  /** The recording being watched, kept so a jump can rebuild from turn zero. */
  replaySource: {
    id: string;
    seed: number;
    players: [{ id: string; displayName: string }, { id: string; displayName: string }];
    actions: GameAction[];
  } | null;

  overlays: Overlay[];
  /** True while the AI is deliberating; blocks input without disabling the UI. */
  aiThinking: boolean;
  error: string | null;

  // Targeting UI
  selectedAbility: AbilityId | null;
  pendingTargets: CellIndex[];
  orientation: Orientation;
  hoverCell: CellIndex | null;

  startOffline(difficulty: Difficulty, gadgets: GadgetId[]): void;
  /**
   * Loads a finished match for playback.
   *
   * A replay is not a recording — it is the action log fed through the same
   * engine that produced it in the first place. That is why the animations,
   * the battle log and the statistics panel all work here without a single
   * line of replay-specific code (ADR-002).
   */
  startReplay(replay: {
    id: string;
    seed: number;
    players: [{ id: string; displayName: string }, { id: string; displayName: string }];
    actions: GameAction[];
  }): void;
  /** Applies the next action, animations and all. Returns false at the end. */
  replayStep(): boolean;
  /** Rebuilds from the start and fast-forwards, without playing effects. */
  replayJump(index: number): void;

  /** Seats an online match; the transport owns everything after this. */
  startOnline(config: {
    gameId: string;
    seed: number;
    viewer: PlayerSlot;
    players: [{ id: string; displayName: string }, { id: string; displayName: string }];
    gadgets: GadgetId[];
    transport: Transport;
  }): void;
  /**
   * Applies one entry from the action log — the only way state advances online.
   * Rejections are surfaced rather than swallowed: online they mean the two
   * clients disagree about the rules, which is never a cosmetic problem.
   */
  applyFromLog(action: GameAction, options: ApplyOptions): boolean;
  submitFleet(ships: PlacedShip[], mines: CellIndex[], decoys: CellIndex[]): void;
  selectAbility(id: AbilityId | null): void;
  setOrientation(o: Orientation): void;
  setHover(cell: CellIndex | null): void;
  /** The single entry point for clicking an enemy cell. */
  targetCell(cell: CellIndex): void;
  useAbilityOnOwnShip(id: AbilityId, shipId: string): void;
  resign(): void;
  clearError(): void;
  reset(): void;

  // Derived.
  // NOTE: there is deliberately no `view()` here. Returning a freshly built
  // projection from a Zustand selector hands React a new snapshot on every
  // render and trips useSyncExternalStore's identity check. Use the memoised
  // `useMatchView()` hook instead.
  canUse(id: AbilityId): { ok: boolean; reason?: string };
  abilityCost(id: AbilityId): number;
}

export const useMatchStore = create<MatchStore>((set, get) => {
  /** Builds the context abilities are validated against, for UI previews. */
  function context(state: GameState, slot: PlayerSlot): AbilityContext {
    return {
      state,
      attacker: state.players[slot],
      defender: state.players[slot === 0 ? 1 : 0],
      slot,
      rng: { ...state.rng }, // a copy: previews must never advance the stream
      effects: [],
      turnEnded: false,
      earnedExtraTurn: false,
    };
  }

  /** Schedules the visual playback of one batch of effects. */
  function enqueue(effects: Effect[], viewer: PlayerSlot): void {
    let delay = 0;
    for (const effect of projectEffects(effects, viewer)) {
      const timing = EFFECT_TIMING[effect.kind] ?? DEFAULT_TIMING;
      const overlay: Overlay = {
        id: ++overlayId,
        effect,
        board: boardOf(effect, viewer),
      };
      const at = delay;
      setTimeout(() => {
        set((s) => ({ overlays: [...s.overlays, overlay] }));

        // Read at playback time, not when the batch was queued, so muting
        // mid-animation takes effect immediately.
        if (useUiStore.getState().sound) {
          const sound = soundFor(effect, viewer);
          if (sound) playSfx(sound);
        }
        setTimeout(
          () =>
            set((s) => ({ overlays: s.overlays.filter((o) => o.id !== overlay.id) })),
          timing.ttl,
        );
      }, at);
      delay += timing.stagger;
    }
  }

  /**
   * The sound an effect makes, or nothing if it is a silent one.
   *
   * Derived from the same effect stream that drives the animation, so a sound
   * can never play for something the player did not see happen.
   */
  function soundFor(effect: Effect, viewer: PlayerSlot): SfxName | null {
    switch (effect.kind) {
      case 'shot':
        if (effect.result === 'sunk') return 'sunk';
        // A decoy has to sound exactly like a hit, or the ear gives it away.
        return effect.result === 'hit' || effect.result === 'decoy' ? 'hit' : 'miss';
      case 'mine':
        return 'mine';
      case 'radar':
        return 'radar';
      case 'torpedoRun':
        return 'torpedo';
      case 'weather':
        return 'weather';
      case 'gameOver':
        return effect.winner === viewer ? 'victory' : 'defeat';
      default:
        return null;
    }
  }

  /** Which of the two boards an effect should be drawn on. */
  function boardOf(effect: Effect, viewer: PlayerSlot): 'own' | 'enemy' {
    switch (effect.kind) {
      case 'shot':
      case 'radar':
      case 'radarBlocked':
      case 'recon':
      case 'torpedoRun':
        return effect.by === viewer ? 'enemy' : 'own';
      case 'mine':
      case 'shipSunk':
      case 'smoke':
      case 'dive':
      case 'surface':
      case 'armorAbsorb':
      case 'repair':
        return effect.owner === viewer ? 'own' : 'enemy';
      default:
        return 'own';
    }
  }

  /** Applies an action, records it, and plays back what happened. */
  function dispatch(action: GameAction, options: ApplyOptions = {}): boolean {
    const current = get().state;
    if (!current) return false;

    const result = applyAction(current, action, options);
    if (!result.ok) {
      set({ error: result.error ?? 'error.abilityUnavailable' });
      return false;
    }

    set((s) => ({
      state: result.state,
      actionLog: [...s.actionLog, action],
      replayLog: [
        ...s.replayLog,
        {
          action,
          ...(options.resolution ? { resolution: options.resolution } : {}),
          ...(options.rngCursor !== undefined ? { rngCursor: options.rngCursor } : {}),
        },
      ],
      error: null,
      selectedAbility: null,
      pendingTargets: [],
    }));
    enqueue(result.effects, get().viewer);
    return true;
  }

  /**
   * Offline: apply now. Online: hand to the transport and wait for the log.
   *
   * The wait is not a limitation, it is the protocol — the opponent's client
   * has to resolve the shot before anyone can know what happened.
   */
  function emit(action: GameAction): boolean {
    const { mode, transport } = get();
    // Playback is a recording. Nothing the viewer does may alter it.
    if (mode === 'replay') return false;
    if (mode !== 'online') return dispatch(action);

    if (!transport) {
      set({ error: 'online.disconnected' });
      return false;
    }
    set({
      awaitingRemote: true,
      error: null,
      selectedAbility: null,
      pendingTargets: [],
    });
    transport(action);
    return true;
  }

  /**
   * Runs AI turns until control returns to the human. The AI can chain turns by
   * hitting, so this is a loop rather than a single move — with a pause between
   * each so the player can actually follow what happened.
   */
  function scheduleAiTurn(): void {
    // Guarded here rather than at every call site: online, slot 1 is a person,
    // and an AI quietly playing their turns would be catastrophic.
    if (get().mode !== 'offline') return;
    if (aiTimer) clearTimeout(aiTimer);

    const { state } = get();
    if (!state || state.phase !== 'battle' || state.activePlayer !== AI) {
      set({ aiThinking: false });
      return;
    }

    set({ aiThinking: true });
    aiTimer = setTimeout(() => {
      const snapshot = get().state;
      if (!snapshot || snapshot.phase !== 'battle' || snapshot.activePlayer !== AI) {
        set({ aiThinking: false });
        return;
      }

      const view = projectState(snapshot, AI);
      // The AI gets its OWN stream, derived from the game seed and the turn
      // counter. Two reasons: passing `snapshot.rng` would mutate the stored
      // state in place (breaking the engine's purity contract), and it would
      // couple the number of AI dice rolls to the game's weather rolls, so any
      // tweak to AI heuristics would silently change every past replay.
      const aiRng = createRng((snapshot.rng.seed ^ (snapshot.turn * 0x9e3779b1)) >>> 0);
      const action = chooseAction(
        view,
        snapshot,
        AI,
        AI_PRESETS[get().difficulty],
        aiRng,
      );

      if (!dispatch(action)) {
        // A rejected AI move must not deadlock the match: fall back to any
        // legal cell so the game continues and the bug shows up in the log.
        console.error('AI produced an illegal action', action, get().error);
        const fallback = firstUnshotCell(get().state!, AI);
        if (fallback !== null) dispatch({ type: 'fire', player: AI, cell: fallback });
      }

      scheduleAiTurn();
    }, 620 + Math.random() * 420);
  }

  function firstUnshotCell(state: GameState, slot: PlayerSlot): CellIndex | null {
    const marks = state.players[slot].intel.marks;
    for (let cell = 0; cell < 100; cell++) if (!marks[cell]) return cell;
    return null;
  }

  return {
    state: null,
    viewer: HUMAN,
    difficulty: 'officer',
    actionLog: [],
    replayLog: [],
    mode: 'offline',
    awaitingRemote: false,
    transport: null,
    replayCursor: 0,
    replaySource: null,
    overlays: [],
    aiThinking: false,
    error: null,
    selectedAbility: null,
    pendingTargets: [],
    orientation: 'h',
    hoverCell: null,

    startOffline(difficulty, gadgets) {
      if (aiTimer) clearTimeout(aiTimer);
      const seed = randomSeed();

      const state = createGame({
        id: `offline-${seed}`,
        seed,
        players: [
          { id: 'you', displayName: 'Du', gadgets },
          { id: 'ai', displayName: AI_LABEL[difficulty], isAI: true, gadgets: [] },
        ],
      });

      set({
        state,
        viewer: HUMAN,
        difficulty,
        actionLog: [],
        replayLog: [],
        mode: 'offline',
        transport: null,
        awaitingRemote: false,
        overlays: [],
        aiThinking: false,
        error: null,
        selectedAbility: null,
        pendingTargets: [],
        hoverCell: null,
      });
    },

    startOnline({ gameId, seed, viewer, players, gadgets, transport }) {
      if (aiTimer) clearTimeout(aiTimer);

      const state = createGame({
        id: gameId,
        seed,
        players: [
          {
            id: players[0].id,
            displayName: players[0].displayName,
            // Only our own loadout is known at this point; the opponent's
            // arrives with their (hidden) placement action.
            gadgets: viewer === 0 ? gadgets : [],
          },
          {
            id: players[1].id,
            displayName: players[1].displayName,
            gadgets: viewer === 1 ? gadgets : [],
          },
        ],
      });

      set({
        state,
        viewer,
        mode: 'online',
        transport,
        actionLog: [],
        replayLog: [],
        awaitingRemote: false,
        overlays: [],
        aiThinking: false,
        error: null,
        selectedAbility: null,
        pendingTargets: [],
        hoverCell: null,
      });
    },

    applyFromLog(action, options) {
      const applied = dispatch(action, options);
      set({ awaitingRemote: false });
      return applied;
    },

    startReplay(replay) {
      if (aiTimer) clearTimeout(aiTimer);

      set({
        state: replayGame(replay),
        viewer: HUMAN,
        mode: 'replay',
        transport: null,
        replaySource: replay,
        replayCursor: 0,
        actionLog: [],
        replayLog: [],
        awaitingRemote: false,
        overlays: [],
        aiThinking: false,
        error: null,
        selectedAbility: null,
        pendingTargets: [],
        hoverCell: null,
      });
    },

    replayStep() {
      const { replaySource, replayCursor } = get();
      if (!replaySource || replayCursor >= replaySource.actions.length) return false;

      const applied = dispatch(replaySource.actions[replayCursor]);
      set({ replayCursor: replayCursor + 1 });
      return applied;
    },

    replayJump(index) {
      const { replaySource } = get();
      if (!replaySource) return;

      const target = Math.max(0, Math.min(index, replaySource.actions.length));
      try {
        /*
         * Rebuilt from turn zero rather than stepped backwards. The engine has
         * no inverse — undoing a shot would mean reconstructing which ship was
         * hit, whether it sank and where the RNG stood. Replaying forward is
         * both simpler and correct by construction, and a hundred actions
         * through a pure reducer is instant.
         */
        const { state } = applyAll(
          replayGame(replaySource),
          replaySource.actions.slice(0, target),
        );
        set({ state, replayCursor: target, overlays: [], error: null });
      } catch {
        // Only reachable if a stored log no longer matches the current rules.
        set({ error: 'replay.diverged' });
      }
    },

    submitFleet(ships, mines, decoys) {
      const { state, difficulty, mode, viewer } = get();
      if (!state) return;

      const ownGadgets = state.players[viewer].gadgets;

      if (mode === 'online') {
        // The fleet itself never travels: the transport writes it to the
        // player's private document and publishes only the commitment hash.
        emit({ type: 'placeFleet', player: viewer, ships, mines, decoys, gadgets: ownGadgets });
        return;
      }

      if (
        !dispatch({
          type: 'placeFleet',
          player: HUMAN,
          ships,
          mines,
          decoys,
          gadgets: ownGadgets,
        })
      ) {
        return;
      }

      // The AI lays out its own fleet from the shared seeded stream.
      const rng = createRng(get().state!.rng.seed ^ 0x5eed);
      const aiShips = autoPlaceFleet(rng, AI);
      const aiLoadout = autoPlaceLoadout(rng, aiShips);
      dispatch({
        type: 'placeFleet',
        player: AI,
        ships: aiShips,
        mines: aiLoadout.mines,
        decoys: aiLoadout.decoys,
        gadgets: difficulty === 'admiral' ? ['efficientRadar', 'extraMine'] : [],
      });

      if (get().state?.activePlayer === AI) scheduleAiTurn();
    },

    selectAbility(id) {
      const { selectedAbility } = get();
      set({
        selectedAbility: selectedAbility === id ? null : id,
        pendingTargets: [],
        error: null,
      });
    },

    setOrientation(orientation) {
      set({ orientation });
    },

    setHover(hoverCell) {
      set({ hoverCell });
    },

    targetCell(cell) {
      const {
        state,
        selectedAbility,
        pendingTargets,
        orientation,
        aiThinking,
        awaitingRemote,
        viewer,
        mode,
      } = get();
      if (!state || state.phase !== 'battle' || aiThinking || awaitingRemote) return;
      if (mode === 'replay') return;
      if (state.activePlayer !== viewer) {
        set({ error: 'error.notYourTurn' });
        return;
      }

      // No ability selected → the free standard shot.
      if (!selectedAbility) {
        emit({ type: 'fire', player: viewer, cell });
        if (get().state?.activePlayer === AI) scheduleAiTurn();
        return;
      }

      const def = ABILITIES[selectedAbility];

      // Multi-target abilities collect clicks until they have enough.
      if (def.targeting === 'multi') {
        const needed = def.targetCount ?? 1;
        const next = pendingTargets.includes(cell)
          ? pendingTargets.filter((c) => c !== cell)
          : [...pendingTargets, cell];

        if (next.length < needed) {
          set({ pendingTargets: next, error: null });
          return;
        }
        emit({
          type: 'useAbility',
          player: viewer,
          ability: selectedAbility,
          target: { cells: next.slice(0, needed) },
        });
        if (get().state?.activePlayer === AI) scheduleAiTurn();
        return;
      }

      const target: AbilityTarget = { cell };
      if (def.targeting === 'line') target.orientation = orientation;

      emit({
        type: 'useAbility',
        player: viewer,
        ability: selectedAbility,
        target,
      });
      if (get().state?.activePlayer === AI) scheduleAiTurn();
    },

    useAbilityOnOwnShip(id, shipId) {
      const { state, aiThinking, awaitingRemote, viewer } = get();
      if (!state || state.phase !== 'battle' || aiThinking || awaitingRemote) return;
      emit({ type: 'useAbility', player: viewer, ability: id, target: { shipId } });
      if (get().state?.activePlayer === AI) scheduleAiTurn();
    },

    resign() {
      if (aiTimer) clearTimeout(aiTimer);
      emit({ type: 'resign', player: get().viewer });
      set({ aiThinking: false });
    },

    clearError() {
      set({ error: null });
    },

    reset() {
      if (aiTimer) clearTimeout(aiTimer);
      set({
        state: null,
        actionLog: [],
        replayLog: [],
        mode: 'offline',
        transport: null,
        awaitingRemote: false,
        replaySource: null,
        replayCursor: 0,
        overlays: [],
        aiThinking: false,
        error: null,
        selectedAbility: null,
        pendingTargets: [],
        hoverCell: null,
      });
    },

    canUse(id) {
      const { state, viewer } = get();
      if (!state || state.phase !== 'battle') return { ok: false };
      return checkAbility(id, context(state, viewer));
    },

    abilityCost(id) {
      const { state, viewer } = get();
      if (!state) return ABILITIES[id].baseCost;
      return ABILITIES[id].cost(context(state, viewer));
    },
  };
});

const AI_LABEL: Record<Difficulty, string> = {
  recruit: 'Rekrut Rasmus',
  officer: 'Offizier Okka',
  admiral: 'Admiral Adler',
};
