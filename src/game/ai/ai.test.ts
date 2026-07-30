/**
 * AI integration tests.
 *
 * Running full AI-vs-AI matches is the cheapest way to prove the whole loop —
 * placement, turn order, energy, abilities, weather, victory — actually
 * terminates and never deadlocks. It also catches balance regressions: if a
 * change makes matches take 400 turns, this test starts failing.
 */

import { describe, expect, it } from 'vitest';
import { AI_PRESETS, chooseAction, densityMap, buildKnowledge, type Difficulty } from './opponent';
import {
  applyAction,
  autoPlaceFleet,
  autoPlaceLoadout,
  createGame,
  createRng,
  projectState,
  type GameState,
  type PlayerSlot,
} from '../engine';

/** Plays one complete match between two AIs and returns the finished state. */
function playMatch(seed: number, a: Difficulty, b: Difficulty): GameState {
  const rng = createRng(seed);
  let state = createGame({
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
    expect(result.ok).toBe(true);
    state = result.state;
  }

  expect(state.phase).toBe('battle');

  const configs = [AI_PRESETS[a], AI_PRESETS[b]];
  let guard = 0;

  while (state.phase === 'battle' && guard++ < 1000) {
    const slot = state.activePlayer;
    const view = projectState(state, slot);
    const action = chooseAction(view, state, slot, configs[slot], rng);
    const result = applyAction(state, action);

    if (!result.ok) {
      // A rejected AI move is a real bug — fall back to any legal shot so the
      // test reports the ROOT cause rather than hanging.
      throw new Error(`AI produced an illegal action: ${result.error} — ${JSON.stringify(action)}`);
    }
    state = result.state;
  }

  expect(guard).toBeLessThan(1000);
  return state;
}

describe('AI opponent', () => {
  it('completes a match without producing an illegal action', () => {
    const state = playMatch(1234, 'officer', 'officer');
    expect(state.phase).toBe('finished');
    expect(state.winner).not.toBeNull();
    expect(state.endReason).toBe('fleetDestroyed');
  });

  it('finishes matches at every difficulty pairing', () => {
    const levels: Difficulty[] = ['recruit', 'officer', 'admiral'];
    for (const a of levels) {
      for (const b of levels) {
        const state = playMatch(777, a, b);
        expect(state.phase).toBe('finished');
      }
    }
  });

  it('is deterministic — the same seed replays the same match', () => {
    const first = playMatch(5150, 'admiral', 'officer');
    const second = playMatch(5150, 'admiral', 'officer');
    expect(first.winner).toBe(second.winner);
    expect(first.turn).toBe(second.turn);
    expect(JSON.stringify(first.log)).toBe(JSON.stringify(second.log));
  });

  it('lets the admiral beat the recruit over a run of matches', () => {
    let admiralWins = 0;
    const rounds = 24;
    for (let i = 0; i < rounds; i++) {
      // Slot 0 is the admiral, so a win by slot 0 is a win for skill.
      const state = playMatch(9000 + i, 'admiral', 'recruit');
      if (state.winner === 0) admiralWins += 1;
    }
    // Slot 0 also moves first, so some edge is expected regardless; the bar is
    // set at "clearly better than a coin flip", not at perfection.
    expect(admiralWins).toBeGreaterThan(rounds * 0.7);
  });

  it('resolves matches in a sane number of turns', () => {
    const state = playMatch(4321, 'admiral', 'admiral');
    // 20 ship cells each; a perfect game is ~40 turns, a bad one should still
    // not drag past the whole board being explored twice over.
    expect(state.turn).toBeGreaterThan(20);
    expect(state.turn).toBeLessThan(300);
  });
});

describe('AI knowledge', () => {
  it('cannot see unsunk enemy ships', () => {
    const rng = createRng(3);
    let state = createGame({
      id: 'k',
      seed: 3,
      players: [
        { id: 'a', displayName: 'A', isAI: true },
        { id: 'b', displayName: 'B', isAI: true },
      ],
    });
    for (const slot of [0, 1] as PlayerSlot[]) {
      const ships = autoPlaceFleet(rng, slot);
      const loadout = autoPlaceLoadout(rng, ships);
      state = applyAction(state, {
        type: 'placeFleet',
        player: slot,
        ships,
        mines: loadout.mines,
        decoys: loadout.decoys,
        gadgets: [],
      }).state;
    }

    const view = projectState(state, 0);
    const knowledge = buildKnowledge(view, true);

    // Nothing has been shot yet, so the AI knows nothing at all.
    expect(Object.keys(knowledge.marks)).toHaveLength(0);
    expect(knowledge.water.size).toBe(0);
    expect(knowledge.remainingSizes).toHaveLength(10);

    // The density map must therefore be smooth, with no spike on a real ship.
    const density = densityMap(knowledge);
    const enemyCells = new Set(state.players[1].ships.flatMap((s) => s.cells));
    const onShip = [...enemyCells].map((c) => density[c]);
    const offShip = density.filter((_, i) => !enemyCells.has(i));
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

    // If projection leaked, ship cells would score noticeably higher.
    expect(Math.abs(avg(onShip) - avg(offShip))).toBeLessThan(avg(offShip) * 0.35);
  });
});
