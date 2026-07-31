/**
 * Levels, XP and match rewards — pure arithmetic, no storage.
 *
 * Kept out of the store so the same numbers can be shown before a match is
 * saved, recomputed for a replay, and asserted in a test without touching
 * localStorage or Firestore.
 */

import {
  COINS_PER_LOSS,
  COINS_PER_WIN,
  COINS_PERFECT_WIN_BONUS,
  XP_PER_LOSS,
  XP_PER_WIN,
} from '../engine/constants';
import type { MatchOutcome } from './achievements';

/**
 * XP needed to reach a level, counted from zero.
 *
 * Quadratic on purpose: level 2 arrives after a single good match, level 20
 * takes a season. A linear curve would either make the first levels a chore or
 * the later ones meaningless.
 */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return (150 * (level - 1) * level) / 2;
}

/** The level a given amount of XP corresponds to. */
export function levelFor(xp: number): number {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level += 1;
  return level;
}

export interface LevelProgress {
  level: number;
  /** XP earned inside the current level. */
  into: number;
  /** XP the current level spans in total. */
  span: number;
  /** 0..1, for the progress bar. */
  fraction: number;
}

export function levelProgress(xp: number): LevelProgress {
  const level = levelFor(xp);
  const floor = xpForLevel(level);
  const ceiling = xpForLevel(level + 1);
  const span = ceiling - floor;
  const into = xp - floor;
  return { level, into, span, fraction: span === 0 ? 1 : into / span };
}

export interface Reward {
  coins: number;
  xp: number;
  /** Set when the perfect-win bonus applied, so the UI can call it out. */
  perfectBonus: boolean;
}

/**
 * What a finished match pays out.
 *
 * A loss still pays. Losing five in a row and earning nothing is how players
 * stop playing; a quarter of the winner's purse keeps progress moving without
 * making defeat attractive.
 */
export function rewardFor(outcome: MatchOutcome): Reward {
  if (!outcome.won) {
    return { coins: COINS_PER_LOSS, xp: XP_PER_LOSS, perfectBonus: false };
  }

  const perfectBonus = outcome.perfect;
  return {
    coins: COINS_PER_WIN + (perfectBonus ? COINS_PERFECT_WIN_BONUS : 0),
    xp: XP_PER_WIN,
    perfectBonus,
  };
}
