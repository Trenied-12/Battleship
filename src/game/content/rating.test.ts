/**
 * ELO tests.
 *
 * Ratings are the one number players argue about, so the properties worth
 * pinning down are the ones that make a system feel fair: beating someone
 * stronger is worth more, the exchange is symmetric, and nothing can run away.
 */

import { describe, expect, it } from 'vitest';
import { ELO_START, eloDelta, expectedScore, kFactorFor, nextElo } from './rating';
import { ELO_K_FACTOR } from '../engine/constants';

describe('expected score', () => {
  it('is even between equals', () => {
    expect(expectedScore(1500, 1500)).toBeCloseTo(0.5);
  });

  it('favours the higher rating', () => {
    expect(expectedScore(1800, 1200)).toBeGreaterThan(0.9);
    expect(expectedScore(1200, 1800)).toBeLessThan(0.1);
  });

  it('always sums to one across the pair', () => {
    for (const [a, b] of [[1000, 1000], [1400, 1100], [900, 2200]]) {
      expect(expectedScore(a, b) + expectedScore(b, a)).toBeCloseTo(1);
    }
  });
});

describe('rating changes', () => {
  it('pays more for beating someone stronger', () => {
    const upset = eloDelta(1200, 1800, true);
    const expected = eloDelta(1800, 1200, true);
    expect(upset).toBeGreaterThan(expected);
  });

  it('costs more to lose to someone weaker', () => {
    const embarrassing = eloDelta(1800, 1200, false);
    const forgivable = eloDelta(1200, 1800, false);
    expect(embarrassing).toBeLessThan(forgivable);
  });

  it('moves at most the K-factor', () => {
    for (const own of [0, 800, 1500, 2400, 4000]) {
      for (const other of [0, 1000, 2000, 4000]) {
        expect(Math.abs(eloDelta(own, other, true))).toBeLessThanOrEqual(ELO_K_FACTOR);
        expect(Math.abs(eloDelta(own, other, false))).toBeLessThanOrEqual(ELO_K_FACTOR);
      }
    }
  });

  it('stays inside the range the security rules accept', () => {
    // firestore.rules refuses anything outside 0..4000; a value the client
    // computed but the server rejects would silently stop the sync.
    expect(nextElo(0, 4000, false)).toBeGreaterThanOrEqual(0);
    expect(nextElo(4000, 0, true)).toBeLessThanOrEqual(4000);
  });

  it('gains on a win and loses on a defeat between equals', () => {
    expect(eloDelta(ELO_START, ELO_START, true)).toBeGreaterThan(0);
    expect(eloDelta(ELO_START, ELO_START, false)).toBeLessThan(0);
  });

  it('is a zero-sum exchange between equals', () => {
    const winner = eloDelta(1500, 1500, true);
    const loser = eloDelta(1500, 1500, false);
    expect(winner + loser).toBe(0);
  });
});

describe('placement', () => {
  it('moves new accounts faster', () => {
    expect(kFactorFor(0)).toBeGreaterThan(kFactorFor(50));
  });

  it('settles to the standard factor once placed', () => {
    expect(kFactorFor(50)).toBe(ELO_K_FACTOR);
  });
});
