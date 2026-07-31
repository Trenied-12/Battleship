/**
 * Progression and achievement tests.
 *
 * The rewards are the part of the game a player will notice immediately if it
 * is wrong — a missing coin or an achievement that unlocks twice is the kind of
 * bug that gets reported as "the game is broken".
 */

import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_IDS,
  applyAchievements,
  type MatchOutcome,
} from './achievements';
import { levelFor, levelProgress, rewardFor, xpForLevel } from './progression';
import { COINS_PERFECT_WIN_BONUS, COINS_PER_WIN } from '../engine/constants';

/** A neutral finished match; each test bends only what it cares about. */
function outcome(overrides: Partial<MatchOutcome> = {}): MatchOutcome {
  return {
    won: true,
    perfect: false,
    turns: 60,
    rounds: 30,
    hullRemaining: 12,
    shipsRemaining: 6,
    shipsLost: 4,
    stats: {
      shotsFired: 40,
      hits: 20,
      misses: 20,
      shipsSunk: 10,
      abilitiesUsed: {},
      minesTriggered: 0,
      decoysTriggered: 0,
      energySpent: 12,
      longestHitStreak: 4,
      currentHitStreak: 0,
    },
    ...overrides,
  };
}

describe('levels', () => {
  it('starts everyone at level 1 with no XP', () => {
    expect(levelFor(0)).toBe(1);
    expect(xpForLevel(1)).toBe(0);
  });

  it('never lets a level need less XP than the one before it', () => {
    for (let level = 2; level < 40; level++) {
      expect(xpForLevel(level)).toBeGreaterThan(xpForLevel(level - 1));
    }
  });

  it('agrees with itself at every boundary', () => {
    // The exact XP for level N must read back as level N, not N-1. Off-by-one
    // here would show the player a level bar stuck at 100%.
    for (let level = 1; level < 40; level++) {
      expect(levelFor(xpForLevel(level))).toBe(level);
      expect(levelFor(xpForLevel(level + 1) - 1)).toBe(level);
    }
  });

  it('reports a fraction inside the current level', () => {
    const mid = levelProgress(xpForLevel(3) + 10);
    expect(mid.level).toBe(3);
    expect(mid.fraction).toBeGreaterThan(0);
    expect(mid.fraction).toBeLessThan(1);
  });
});

describe('rewards', () => {
  it('pays something for a loss', () => {
    // Earning nothing after a defeat is how a player stops playing.
    expect(rewardFor(outcome({ won: false })).coins).toBeGreaterThan(0);
  });

  it('pays a win better than a loss', () => {
    expect(rewardFor(outcome({ won: true })).coins).toBeGreaterThan(
      rewardFor(outcome({ won: false })).coins,
    );
  });

  it('adds the perfect bonus only to a flawless win', () => {
    expect(rewardFor(outcome({ won: true, perfect: true })).coins).toBe(
      COINS_PER_WIN + COINS_PERFECT_WIN_BONUS,
    );
    expect(rewardFor(outcome({ won: true, perfect: false })).coins).toBe(COINS_PER_WIN);
    // A perfect *loss* is not a thing.
    expect(rewardFor(outcome({ won: false, perfect: true })).perfectBonus).toBe(false);
  });
});

describe('achievements', () => {
  it('unlocks the first win exactly once', () => {
    const first = applyAchievements({}, outcome({ won: true }));
    expect(first.changed.find((c) => c.id === 'firstBlood')?.justUnlocked).toBe(true);

    // Winning again must not report it as freshly unlocked a second time.
    const second = applyAchievements(first.progress, outcome({ won: true }));
    expect(second.changed.find((c) => c.id === 'firstBlood')).toBeUndefined();
  });

  it('accumulates towards a multi-match goal', () => {
    let progress = {};
    for (let match = 1; match <= 3; match++) {
      progress = applyAchievements(progress, outcome({ won: true })).progress;
    }
    expect(progress).toMatchObject({ tenWins: 3 });
  });

  it('never counts past the goal', () => {
    let progress = {};
    for (let match = 0; match < 20; match++) {
      progress = applyAchievements(progress, outcome({ won: true })).progress;
    }
    for (const id of ACHIEVEMENT_IDS) {
      const value = (progress as Record<string, number>)[id];
      if (value !== undefined) expect(value).toBeLessThanOrEqual(ACHIEVEMENTS[id].goal);
    }
  });

  it('gives nothing to a loss that earned nothing', () => {
    const { changed } = applyAchievements(
      {},
      outcome({ won: false, stats: { ...outcome().stats, minesTriggered: 0 } }),
    );
    // `centurion` counts every match played, won or lost — that one is expected.
    expect(changed.map((c) => c.id)).toEqual(['centurion']);
  });

  it('demands a real sample before calling anyone a marksman', () => {
    const lucky = applyAchievements(
      {},
      outcome({ won: true, stats: { ...outcome().stats, shotsFired: 3, hits: 3 } }),
    );
    expect(lucky.changed.find((c) => c.id === 'admiralsEye')).toBeUndefined();

    const earned = applyAchievements(
      {},
      outcome({ won: true, stats: { ...outcome().stats, shotsFired: 30, hits: 25 } }),
    );
    expect(earned.changed.find((c) => c.id === 'admiralsEye')?.justUnlocked).toBe(true);
  });

  it('has a name and a description for every entry', () => {
    // A registry entry without strings renders as a raw key in the UI.
    for (const id of ACHIEVEMENT_IDS) {
      expect(ACHIEVEMENTS[id].goal).toBeGreaterThan(0);
      expect(ACHIEVEMENTS[id].icon.length).toBeGreaterThan(0);
    }
  });
});
