/**
 * Memoised access to the fog-of-war projection.
 *
 * `projectState` builds a fresh object on every call. Using it directly as a
 * Zustand selector (`useMatchStore(s => s.view())`) hands React a new snapshot
 * on every render, which trips useSyncExternalStore's identity check and warns
 * "The result of getSnapshot should be cached to avoid an infinite loop" —
 * in the worst case an actual render loop.
 *
 * Selecting the raw state and memoising the projection fixes it properly: the
 * engine returns a new state object exactly once per action, so this recomputes
 * exactly when something really changed.
 */

import { useMemo } from 'react';
import { projectState, type PlayerView } from '@/game/engine';
import { useMatchStore } from './matchStore';

export function useMatchView(): PlayerView | null {
  const state = useMatchStore((s) => s.state);
  const viewer = useMatchStore((s) => s.viewer);

  return useMemo(
    () => (state ? projectState(state, viewer) : null),
    [state, viewer],
  );
}
