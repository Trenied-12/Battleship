/**
 * Coins, XP, achievements and unlocked gadgets.
 *
 * Persisted to localStorage rather than Firestore, deliberately: the offline
 * game is the game for anyone who never signs in, and their progress must
 * survive a reload all the same. When an account exists this is the local
 * mirror that gets pushed up — a device the player has used offline for a week
 * still has something to sync.
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  applyAchievements,
  type AchievementProgress,
  type AchievementUnlock,
  type MatchOutcome,
} from '@/game/content/achievements';
import { levelFor, rewardFor, type Reward } from '@/game/content/progression';
import { GADGETS, STARTER_GADGETS } from '@/game/content/gadgets';
import type { GadgetId } from '@/game/engine';

/** Everything one finished match awarded, kept so the result screen can show it. */
export interface MatchRecord {
  matchId: string;
  reward: Reward;
  changed: AchievementUnlock[];
  levelBefore: number;
  levelAfter: number;
}

export interface Lifetime {
  gamesPlayed: number;
  wins: number;
  losses: number;
  currentStreak: number;
  bestStreak: number;
  shotsFired: number;
  hits: number;
  shipsSunk: number;
  shipsLost: number;
  minesTriggered: number;
  perfectWins: number;
  fastestWinTurns: number | null;
  /** Ability id → how often it was used, for the "favourite weapon" stat. */
  abilityUsage: Record<string, number>;
}

const EMPTY_LIFETIME: Lifetime = {
  gamesPlayed: 0,
  wins: 0,
  losses: 0,
  currentStreak: 0,
  bestStreak: 0,
  shotsFired: 0,
  hits: 0,
  shipsSunk: 0,
  shipsLost: 0,
  minesTriggered: 0,
  perfectWins: 0,
  fastestWinTurns: null,
  abilityUsage: {},
};

export interface ProgressionStore {
  coins: number;
  xp: number;
  unlockedGadgets: GadgetId[];
  achievements: AchievementProgress;
  lifetime: Lifetime;
  /** The most recent match, so the result screen shows what it earned. */
  lastMatch: MatchRecord | null;

  /** Folds a finished match in. Safe to call twice — the id makes it idempotent. */
  recordMatch(matchId: string, outcome: MatchOutcome): MatchRecord;
  buyGadget(id: GadgetId): { ok: boolean; reason?: string };
  reset(): void;
}

export const useProgressionStore = create<ProgressionStore>()(
  persist(
    (set, get) => ({
      coins: 0,
      xp: 0,
      unlockedGadgets: [...STARTER_GADGETS],
      achievements: {},
      lifetime: { ...EMPTY_LIFETIME },
      lastMatch: null,

      recordMatch(matchId, outcome) {
        const existing = get().lastMatch;
        // React can render the result screen more than once; paying twice for
        // the same match would be a quiet duplication bug.
        if (existing?.matchId === matchId) return existing;

        const reward = rewardFor(outcome);
        const { progress, changed } = applyAchievements(get().achievements, outcome);

        const xpBefore = get().xp;
        const xpAfter = xpBefore + reward.xp;
        const before = get().lifetime;

        const record: MatchRecord = {
          matchId,
          reward,
          changed,
          levelBefore: levelFor(xpBefore),
          levelAfter: levelFor(xpAfter),
        };

        const streak = outcome.won ? before.currentStreak + 1 : 0;

        set({
          coins: get().coins + reward.coins,
          xp: xpAfter,
          achievements: progress,
          lastMatch: record,
          lifetime: {
            gamesPlayed: before.gamesPlayed + 1,
            wins: before.wins + (outcome.won ? 1 : 0),
            losses: before.losses + (outcome.won ? 0 : 1),
            currentStreak: streak,
            bestStreak: Math.max(before.bestStreak, streak),
            shotsFired: before.shotsFired + outcome.stats.shotsFired,
            hits: before.hits + outcome.stats.hits,
            shipsSunk: before.shipsSunk + outcome.stats.shipsSunk,
            shipsLost: before.shipsLost + outcome.shipsLost,
            minesTriggered: before.minesTriggered + outcome.stats.minesTriggered,
            perfectWins: before.perfectWins + (outcome.won && outcome.perfect ? 1 : 0),
            fastestWinTurns: outcome.won
              ? Math.min(before.fastestWinTurns ?? Infinity, outcome.turns)
              : before.fastestWinTurns,
            abilityUsage: mergeUsage(before.abilityUsage, outcome.stats.abilitiesUsed),
          },
        });

        return record;
      },

      buyGadget(id) {
        const { coins, unlockedGadgets, xp } = get();
        if (unlockedGadgets.includes(id)) return { ok: false, reason: 'shop.alreadyOwned' };

        const def = GADGETS[id];
        if (levelFor(xp) < def.requiredLevel) return { ok: false, reason: 'shop.levelTooLow' };
        if (coins < def.price) return { ok: false, reason: 'shop.notEnoughCoins' };

        set({ coins: coins - def.price, unlockedGadgets: [...unlockedGadgets, id] });
        return { ok: true };
      },

      reset() {
        set({
          coins: 0,
          xp: 0,
          unlockedGadgets: [...STARTER_GADGETS],
          achievements: {},
          lifetime: { ...EMPTY_LIFETIME },
          lastMatch: null,
        });
      },
    }),
    {
      name: 'battleship2.progression',
      storage: createJSONStorage(() => localStorage),
      version: 1,
    },
  ),
);

function mergeUsage(
  before: Record<string, number>,
  match: Partial<Record<string, number>>,
): Record<string, number> {
  const out = { ...before };
  for (const [id, count] of Object.entries(match)) {
    if (count) out[id] = (out[id] ?? 0) + count;
  }
  return out;
}
