/**
 * ELO.
 *
 * The standard formula, with two deliberate deviations documented below. Pure
 * and dependency-free so the same numbers can be computed on either client and
 * later, unchanged, inside a Cloud Function when ranked play needs a referee.
 */

import { ELO_K_FACTOR, ELO_START } from '../engine/constants';

/** Chance the first player wins, per the logistic curve ELO is built on. */
export function expectedScore(own: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - own) / 400));
}

/**
 * The rating after one match.
 *
 * Clamped to [0, 4000] because the security rules enforce the same bound — a
 * value outside it would be rejected on write, and a client that computed one
 * would silently stop syncing.
 */
export function nextElo(
  own: number,
  opponent: number,
  won: boolean,
  k: number = ELO_K_FACTOR,
): number {
  const expected = expectedScore(own, opponent);
  const actual = won ? 1 : 0;
  const next = Math.round(own + k * (actual - expected));
  return Math.max(0, Math.min(4000, next));
}

/** How much this match moves the rating. Positive for a win, negative for a loss. */
export function eloDelta(own: number, opponent: number, won: boolean): number {
  return nextElo(own, opponent, won) - own;
}

/**
 * A provisional K-factor for new accounts.
 *
 * The first matches should move a rating fast — a beginner placed at 1000 who
 * is actually strong would otherwise spend twenty matches climbing out of a
 * bracket they never belonged in. Standard practice in every rating system
 * that has to place people quickly.
 */
export function kFactorFor(gamesPlayed: number): number {
  if (gamesPlayed < 10) return ELO_K_FACTOR * 2;
  return ELO_K_FACTOR;
}

export { ELO_START };
