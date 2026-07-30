/**
 * UI preferences that outlive a single match.
 *
 * Persisted by hand rather than via zustand/middleware/persist: three keys do
 * not justify the extra abstraction, and an explicit read/write makes the
 * migration path obvious when the shape changes.
 */

import { create } from 'zustand';

const STORAGE_KEY = 'bs2:prefs';

export interface Preferences {
  sound: boolean;
  motion: boolean;
  /** Mobile: which board fills the screen. */
  focusedBoard: 'own' | 'enemy';
}

function load(): Preferences {
  const fallback: Preferences = {
    sound: true,
    // Default to the OS setting so the first frame already respects it.
    motion: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    focusedBoard: 'enemy',
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<Preferences>) } : fallback;
  } catch {
    // Private mode, disabled storage, corrupted JSON — defaults are fine.
    return fallback;
  }
}

export interface UiStore extends Preferences {
  toggleSound(): void;
  toggleMotion(): void;
  setFocusedBoard(board: 'own' | 'enemy'): void;
}

export const useUiStore = create<UiStore>((set, get) => {
  function persist(): void {
    const { sound, motion, focusedBoard } = get();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ sound, motion, focusedBoard }));
    } catch {
      // Not being able to remember a preference is never worth an error.
    }
  }

  return {
    ...load(),
    toggleSound() {
      set((s) => ({ sound: !s.sound }));
      persist();
    },
    toggleMotion() {
      set((s) => ({ motion: !s.motion }));
      persist();
    },
    setFocusedBoard(focusedBoard) {
      set({ focusedBoard });
      persist();
    },
  };
});
