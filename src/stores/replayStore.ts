/**
 * Saved matches.
 *
 * A replay is the action log plus the two lines of header needed to rebuild the
 * starting position — seed and player names. Nothing else is stored, because
 * nothing else is needed: feeding that log through the engine reproduces the
 * match exactly, animations and battle log included (ADR-002).
 *
 * The one thing the log alone cannot carry is an online attack: it was resolved
 * against a fleet that never existed on this machine. So each entry keeps the
 * answer it was resolved with, which is why the record is a `ReplayEntry` and
 * not a bare `GameAction`. See `src/game/replay`.
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Replay } from '@/game/replay';

/**
 * How many matches to keep. Old ones fall off the end.
 *
 * An online recording carries a resolution per attack and is the largest thing
 * this app writes to localStorage — tens of kilobytes. Twelve stays far below
 * the origin quota even in the worst case.
 */
const MAX_REPLAYS = 12;

export interface ReplayStore {
  replays: Replay[];
  save(replay: Replay): void;
  remove(id: string): void;
  clear(): void;
}

export const useReplayStore = create<ReplayStore>()(
  persist(
    (set, get) => ({
      replays: [],

      save(replay) {
        // Re-saving the same match must not create a second entry — the result
        // screen can mount more than once.
        const without = get().replays.filter((r) => r.id !== replay.id);
        set({ replays: [replay, ...without].slice(0, MAX_REPLAYS) });
      },

      remove(id) {
        set({ replays: get().replays.filter((r) => r.id !== id) });
      },

      clear() {
        set({ replays: [] });
      },
    }),
    {
      name: 'battleship2.replays',
      storage: createJSONStorage(() => localStorage),
      // Bumped: entries used to be bare actions, which could not replay an
      // online match. Old records are dropped rather than migrated — there is
      // no way to invent the resolutions they never stored.
      version: 2,
    },
  ),
);
