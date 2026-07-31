/**
 * Public surface of the game engine.
 *
 * Everything outside `src/game/` should import from here rather than reaching
 * into individual modules — it keeps the boundary honest and makes an
 * accidental React or Firebase import inside the engine immediately visible.
 */

export * from './types';
export * from './constants';
export * from './board';
export * from './placement';
export * from './projection';
export { applyAction, applyAll } from './reducer';
export { createGame, cloneState, otherSlot, emptyStats } from './state';
export type { GameConfig, PlayerConfig } from './state';
export { fleetDestroyed, isResolved } from './combat';
export type { AbilityContext } from './combat';
export { applyResolution, phantomFleet } from './resolution';
export { createRng, randomSeed, nextInt, nextFloat, pick, shuffle } from './rng';
