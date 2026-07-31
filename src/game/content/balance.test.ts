/**
 * Balance tests (rules v2).
 *
 * Two kinds of assertion live here:
 *
 *  1. **Intent guards** — a number that was chosen for a reason, with the reason
 *     written down. If someone later "cleans up" the artillery price, this is
 *     what tells them why it was cheaper than the torpedo on purpose.
 *  2. **A fairness simulation** — the same AI plays itself across many seeds.
 *     Because everything is seeded, the outcome is identical on every run: this
 *     is a real measurement, not a flaky one.
 */

import { describe, expect, it } from 'vitest';
import {
  ABILITY_COSTS,
  SMOKE_USES_PER_MATCH,
  TORPEDO_RANGE,
  applyAction,
  autoPlaceFleet,
  autoPlaceLoadout,
  createGame,
  createRng,
  projectState,
  type GameState,
  type PlayerSlot,
} from '@/game/engine';
import { torpedoPath } from './abilities/attack';
import { AI_PRESETS, chooseAction } from '@/game/ai/opponent';

// ── Intent guards ────────────────────────────────────────────────────────────

describe('ability pricing', () => {
  it('prices artillery below the torpedo', () => {
    // The whole point of the v2 change: before this, the torpedo was cheaper
    // AND swept ten cells instead of three, so artillery was never worth
    // picking. Precision must be the cheap option, searching the expensive one.
    expect(ABILITY_COSTS.artillery).toBeLessThan(ABILITY_COSTS.torpedo);
  });

  it('keeps the standard shot free', () => {
    // Energy must never gate the basic game. A player who spends nothing still
    // gets to play Battleship.
    expect(ABILITY_COSTS.shot).toBe(0);
  });

  it('prices the torpedo above two turns of income', () => {
    // At +1 energy per turn, seven means genuinely committing to it.
    expect(ABILITY_COSTS.torpedo).toBeGreaterThan(2);
  });
});

describe('torpedo range', () => {
  it('never runs further than its range', () => {
    for (let cell = 0; cell < 100; cell++) {
      expect(torpedoPath(cell, 'h').length).toBeLessThanOrEqual(TORPEDO_RANGE);
      expect(torpedoPath(cell, 'v').length).toBeLessThanOrEqual(TORPEDO_RANGE);
    }
  });

  it('enters from the edge nearest the cell that was clicked', () => {
    // Clicking the left half comes in from the left…
    expect(torpedoPath(2, 'h')[0]).toBe(0);
    // …and the right half from the right.
    expect(torpedoPath(7, 'h')[0]).toBe(9);
  });

  it('cannot cover a whole line in one shot', () => {
    // The nerf in one assertion: reaching the far side costs a second torpedo.
    expect(TORPEDO_RANGE).toBeLessThan(10);
  });
});

describe('smoke', () => {
  it('is capped per match, not per ship', () => {
    // Ten ships once meant ten screens, which was radar switched off all game.
    expect(SMOKE_USES_PER_MATCH).toBeLessThan(10);
  });
});

// ── Fairness simulation ──────────────────────────────────────────────────────

/** A full match between two identical AIs. Returns the winning slot. */
function simulate(seed: number): PlayerSlot | null {
  const rng = createRng(seed);
  let state: GameState = createGame({
    id: `sim-${seed}`,
    seed,
    players: [
      { id: 'a', displayName: 'A', isAI: true },
      { id: 'b', displayName: 'B', isAI: true },
    ],
  });

  for (const slot of [0, 1] as PlayerSlot[]) {
    const ships = autoPlaceFleet(rng, slot);
    const loadout = autoPlaceLoadout(rng, ships);
    const result = applyAction(state, {
      type: 'placeFleet',
      player: slot,
      ships,
      mines: loadout.mines,
      decoys: loadout.decoys,
      gadgets: [],
    });
    if (!result.ok) throw new Error(`placement failed: ${result.error}`);
    state = result.state;
  }

  for (let turn = 0; turn < 600 && state.phase !== 'finished'; turn++) {
    const slot = state.activePlayer;
    // Each side gets its own stream, exactly as the offline match does, so the
    // AI's dice rolls never disturb the game's own.
    const aiRng = createRng((state.rng.seed ^ (state.turn * 0x9e3779b1)) >>> 0);
    const action = chooseAction(
      projectState(state, slot),
      state,
      slot,
      AI_PRESETS.officer,
      aiRng,
    );

    const result = applyAction(state, action);
    if (result.ok) {
      state = result.state;
      continue;
    }

    // Same safety net the live store uses: never let a rejected AI move
    // deadlock the simulation.
    const fallback = firstUnshot(state, slot);
    if (fallback === null) break;
    const retry = applyAction(state, { type: 'fire', player: slot, cell: fallback });
    if (!retry.ok) break;
    state = retry.state;
  }

  return state.winner;
}

function firstUnshot(state: GameState, slot: PlayerSlot): number | null {
  const marks = state.players[slot].intel.marks;
  for (let cell = 0; cell < 100; cell++) if (!marks[cell]) return cell;
  return null;
}

describe('fairness', () => {
  // Slow by nature: each sample is a complete match with density analysis on
  // every turn. Worth the seconds — this is the only test that measures the
  // ruleset as a whole rather than one rule at a time.
  it('does not hand the match to whoever shoots first', () => {
    const SAMPLES = 60;
    let first = 0;
    let decided = 0;

    for (let seed = 1; seed <= SAMPLES; seed++) {
      const winner = simulate(seed * 7919);
      if (winner === null) continue;
      decided += 1;
      if (winner === 0) first += 1;
    }

    // Every match must actually reach a conclusion.
    expect(decided).toBe(SAMPLES);

    const share = first / decided;
    /*
     * Measured over 160 seeds while tuning rules v2: 50.6% for the player who
     * shoots first. The band below is wide because 60 samples cannot resolve a
     * few points either way — at this sample size a genuinely even ruleset
     * still scatters by roughly ±13 points. It is a guard against a lopsided
     * change, not a precision instrument; re-measure with a larger SAMPLES
     * before concluding anything from a value inside the band.
     */
    // Moving first is worth something in Battleship and always will be; the
    // second player's extra energy is there to keep it from being decisive.
    // A band this wide only fails on a genuinely lopsided ruleset.
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.7);
  }, 120_000);
});
