/**
 * Achievements as data.
 *
 * Every entry is a pure function from "what happened in this match" to "how
 * much progress that is worth". No achievement may read the store, the clock or
 * the network — which is what lets the whole set be evaluated for a replay, for
 * a match that ended offline, and in a test, with identical results.
 *
 * Adding one is a single entry in ACHIEVEMENTS plus two strings in de.ts.
 */

import { TOTAL_SHIP_CELLS } from '../../engine/constants';
import type { GameState, MatchStats, PlayerSlot } from '../../engine/types';

export type AchievementId =
  | 'firstBlood'
  | 'tenWins'
  | 'centurion'
  | 'perfectionist'
  | 'lastPlank'
  | 'saboteur'
  | 'radarMaster'
  | 'marksman'
  | 'admiralsEye'
  | 'ghostFleet';

/** Everything one finished match says about the player who just played it. */
export interface MatchOutcome {
  won: boolean;
  /** No own ship went down at all. */
  perfect: boolean;
  turns: number;
  rounds: number;
  /** Own ship cells still undamaged — 0 means the fleet was wiped out. */
  hullRemaining: number;
  shipsRemaining: number;
  shipsLost: number;
  stats: MatchStats;
}

export interface AchievementDefinition {
  id: AchievementId;
  icon: string;
  /** Progress needed to unlock. */
  goal: number;
  /**
   * What this match contributes.
   *
   * Returning `goal` in one go is how a one-off feat ("win without losing a
   * ship") unlocks immediately, while returning 1 accumulates across matches.
   */
  earn(outcome: MatchOutcome): number;
}

export const ACHIEVEMENTS: Record<AchievementId, AchievementDefinition> = {
  firstBlood: {
    id: 'firstBlood',
    icon: '🩸',
    goal: 1,
    earn: (o) => (o.won ? 1 : 0),
  },

  tenWins: {
    id: 'tenWins',
    icon: '🎖️',
    goal: 10,
    earn: (o) => (o.won ? 1 : 0),
  },

  centurion: {
    id: 'centurion',
    icon: '💯',
    goal: 100,
    earn: () => 1, // every match counts, won or lost
  },

  perfectionist: {
    id: 'perfectionist',
    icon: '✨',
    goal: 1,
    earn: (o) => (o.won && o.perfect ? 1 : 0),
  },

  lastPlank: {
    id: 'lastPlank',
    icon: '🪵',
    // Won with a single undamaged cell left on the whole board.
    goal: 1,
    earn: (o) => (o.won && o.hullRemaining === 1 ? 1 : 0),
  },

  saboteur: {
    id: 'saboteur',
    icon: '💣',
    goal: 5,
    // Mines of ours that the enemy walked into, summed across matches.
    earn: (o) => o.stats.minesTriggered,
  },

  radarMaster: {
    id: 'radarMaster',
    icon: '📡',
    goal: 50,
    earn: (o) => o.stats.abilitiesUsed.radar ?? 0,
  },

  marksman: {
    id: 'marksman',
    icon: '🎯',
    goal: 1,
    // Twenty consecutive hits without a single miss in between.
    earn: (o) => (o.stats.longestHitStreak >= 20 ? 1 : 0),
  },

  admiralsEye: {
    id: 'admiralsEye',
    icon: '🧠',
    goal: 1,
    // A win with better than 60% accuracy over at least 25 shots. The shot
    // floor matters: without it, a three-shot fluke would unlock it.
    earn: (o) =>
      o.won && o.stats.shotsFired >= 25 && o.stats.hits / o.stats.shotsFired > 0.6 ? 1 : 0,
  },

  ghostFleet: {
    id: 'ghostFleet',
    icon: '👻',
    goal: 1,
    // Won without ever spending a single point of energy.
    earn: (o) => (o.won && o.stats.energySpent === 0 ? 1 : 0),
  },
};

export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS) as AchievementId[];

/** Progress per achievement, as stored on the profile. */
export type AchievementProgress = Partial<Record<AchievementId, number>>;

/** Reads the outcome of a finished match from the player's point of view. */
export function readOutcome(state: GameState, viewer: PlayerSlot): MatchOutcome {
  const me = state.players[viewer];
  const damaged = me.ships.reduce((sum, ship) => sum + ship.hits.length, 0);
  const shipsLost = me.ships.filter((s) => s.sunk).length;

  return {
    won: state.winner === viewer,
    perfect: shipsLost === 0,
    turns: state.turn,
    rounds: state.round,
    hullRemaining: TOTAL_SHIP_CELLS - damaged,
    shipsRemaining: me.ships.length - shipsLost,
    shipsLost,
    stats: me.stats,
  };
}

export interface AchievementUnlock {
  id: AchievementId;
  /** Progress after this match, capped at the goal. */
  progress: number;
  goal: number;
  /** True only for the match that pushed it over the line. */
  justUnlocked: boolean;
}

/**
 * Folds a finished match into the stored progress.
 *
 * Returns every achievement that moved, so the result screen can show "3 / 10"
 * as well as the ones that actually completed — progress the player cannot see
 * is progress that does not motivate anybody.
 */
export function applyAchievements(
  before: AchievementProgress,
  outcome: MatchOutcome,
): { progress: AchievementProgress; changed: AchievementUnlock[] } {
  const progress: AchievementProgress = { ...before };
  const changed: AchievementUnlock[] = [];

  for (const id of ACHIEVEMENT_IDS) {
    const def = ACHIEVEMENTS[id];
    const earned = def.earn(outcome);
    if (earned <= 0) continue;

    const had = before[id] ?? 0;
    if (had >= def.goal) continue; // already done, nothing left to earn

    const now = Math.min(def.goal, had + earned);
    progress[id] = now;
    changed.push({
      id,
      progress: now,
      goal: def.goal,
      justUnlocked: now >= def.goal,
    });
  }

  return { progress, changed };
}
