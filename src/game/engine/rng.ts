/**
 * Seeded pseudo-random number generator.
 *
 * `Math.random()` is banned inside the engine. Every random decision — weather
 * rolls, shot drift, AI tie-breaks — flows through here, and the cursor lives
 * in the game state. Two clients holding the same seed and the same action log
 * therefore compute bit-identical outcomes, which is what makes replays
 * truthful and multiplayer convergent (ARCHITECTURE §2).
 */

import type { RngState } from './types';

/**
 * mulberry32 — small, fast, well-distributed for game purposes.
 * Pure: the cursor is passed in rather than held in a closure, so a caller can
 * rewind or fork the stream (the replay scrubber relies on this).
 */
function mulberry32(seed: number, cursor: number): number {
  let t = (seed + 0x6d2b79f5 * (cursor + 1)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createRng(seed: number): RngState {
  return { seed: seed >>> 0, cursor: 0 };
}

/** Draws the next float in [0, 1). Advances the cursor in place. */
export function nextFloat(rng: RngState): number {
  const value = mulberry32(rng.seed, rng.cursor);
  rng.cursor += 1;
  return value;
}

/** Draws an integer in [min, max] inclusive. */
export function nextInt(rng: RngState, min: number, max: number): number {
  return min + Math.floor(nextFloat(rng) * (max - min + 1));
}

/** True with the given probability. */
export function chance(rng: RngState, probability: number): boolean {
  return nextFloat(rng) < probability;
}

export function pick<T>(rng: RngState, items: readonly T[]): T {
  return items[nextInt(rng, 0, items.length - 1)];
}

/** Weighted draw. Used for weather so `clear` can dominate the table. */
export function pickWeighted<T extends string>(
  rng: RngState,
  weights: Record<T, number>,
): T {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = nextFloat(rng) * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0];
}

/** Fisher–Yates. Returns a new array; the input is left untouched. */
export function shuffle<T>(rng: RngState, items: readonly T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = nextInt(rng, 0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A seed derived from the clock — only ever called OUTSIDE the engine. */
export function randomSeed(): number {
  return (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
}
