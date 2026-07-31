/**
 * Replays.
 *
 * A replay is not a recording — it is the action log, fed back through the same
 * engine that produced it. There is no second format to keep in sync and no way
 * for a replay to show something the match did not actually do (ADR-002).
 *
 * The only addition online play forces is the resolution: an attack resolved by
 * the opponent's client cannot be recomputed here, because the fleet it was
 * resolved against was never on this machine. So the answer travels with the
 * action, and the engine accepts the pair exactly as it did live.
 */

import {
  applyAction,
  createGame,
  type Effect,
  type EndReason,
  type GameAction,
  type GameState,
  type PlayerSlot,
} from '../engine';

/** One step of the log: what was done, and what the answer was. */
export interface ReplayEntry {
  action: GameAction;
  resolution?: Effect[];
  rngCursor?: number;
}

export interface ReplayMeta {
  id: string;
  finishedAt: number;
  mode: 'offline' | 'online';
  seed: number;
  players: [{ id: string; displayName: string }, { id: string; displayName: string }];
  /** The side this recording was made from — replays are one player's view. */
  viewer: PlayerSlot;
  winner: PlayerSlot | null;
  endReason: EndReason | null;
  turns: number;
  rounds: number;
  rulesVersion: number;
}

export interface Replay extends ReplayMeta {
  entries: ReplayEntry[];
}

/** Packs a finished match into a storable replay. */
export function buildReplay(
  state: GameState,
  entries: ReplayEntry[],
  meta: Pick<ReplayMeta, 'mode' | 'viewer' | 'finishedAt'>,
): Replay {
  return {
    id: state.id,
    finishedAt: meta.finishedAt,
    mode: meta.mode,
    viewer: meta.viewer,
    seed: state.rng.seed,
    players: [
      { id: state.players[0].id, displayName: state.players[0].displayName },
      { id: state.players[1].id, displayName: state.players[1].displayName },
    ],
    winner: state.winner,
    endReason: state.endReason,
    turns: state.turn,
    rounds: state.round,
    rulesVersion: state.rulesVersion,
    entries,
  };
}

export interface ReplayFrame {
  state: GameState;
  /** Effects produced by the step that led here — the animation script. */
  effects: Effect[];
}

/**
 * Rebuilds the match state after `step` entries.
 *
 * Recomputed from the start every time rather than kept as a moving cursor.
 * With at most a few hundred actions that is imperceptible, and it removes the
 * entire class of bug where stepping backwards leaves stale state behind.
 */
export function replayTo(replay: Replay, step: number): ReplayFrame {
  let state = createGame({
    id: replay.id,
    seed: replay.seed,
    players: [
      { id: replay.players[0].id, displayName: replay.players[0].displayName },
      { id: replay.players[1].id, displayName: replay.players[1].displayName },
    ],
  });

  let effects: Effect[] = [];
  const limit = Math.max(0, Math.min(step, replay.entries.length));

  for (let i = 0; i < limit; i++) {
    const entry = replay.entries[i];
    const result = applyAction(state, entry.action, {
      // The log is history: it was legal when it happened, and re-litigating
      // that here would only let a rules change invalidate old recordings.
      trusted: true,
      ...(entry.resolution ? { resolution: entry.resolution } : {}),
      ...(entry.rngCursor !== undefined ? { rngCursor: entry.rngCursor } : {}),
    });

    // A replay that will not play is worth more as a visible stop than as a
    // silently truncated one — but it must not throw in the middle of a render.
    if (!result.ok) break;

    state = result.state;
    effects = result.effects;
  }

  return { state, effects };
}

/** Total steps a replay can be scrubbed through. */
export function replayLength(replay: Replay): number {
  return replay.entries.length;
}
