/**
 * Season 1 (Tarnschild) and the absorb rule it shares with reinforced hulls.
 *
 * The unsinkability test below is the important one. It guards a bug that
 * existed long before the shield did: an absorbed hit marks its cell as a miss,
 * a cell marked miss can never be fired at again, and a sink condition that
 * counted only real hits therefore made protected ships immortal. Nothing in
 * the UI would have shown it — the match simply never ends.
 */

import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createGame,
  projectEffects,
  type GameState,
  type PlacedShip,
  type PlayerSlot,
} from '@/game/engine';
import { ACTIVE_SEASON, seasonUnlocked } from './seasons';
import { availableAbilityIds } from './abilities';

/**
 * A match with hand-placed fleets, so a test can aim at a known cell.
 *
 * Both fleets are laid out in widely spaced rows; the exact positions do not
 * matter beyond being legal and predictable.
 */
function fleetFor(slot: PlayerSlot, baseRow: number): PlacedShip[] {
  const p = `p${slot}`;
  return [
    { id: `${p}-battleship-0`, shipClass: 'battleship', origin: baseRow * 10, orientation: 'h' },
    { id: `${p}-cruiser-0`, shipClass: 'cruiser', origin: (baseRow + 2) * 10, orientation: 'h' },
    { id: `${p}-cruiser-1`, shipClass: 'cruiser', origin: (baseRow + 2) * 10 + 5, orientation: 'h' },
    { id: `${p}-destroyer-0`, shipClass: 'destroyer', origin: (baseRow + 4) * 10, orientation: 'h' },
    { id: `${p}-destroyer-1`, shipClass: 'destroyer', origin: (baseRow + 4) * 10 + 3, orientation: 'h' },
    { id: `${p}-destroyer-2`, shipClass: 'destroyer', origin: (baseRow + 4) * 10 + 6, orientation: 'h' },
    { id: `${p}-submarine-0`, shipClass: 'submarine', origin: (baseRow + 6) * 10, orientation: 'h' },
    { id: `${p}-submarine-1`, shipClass: 'submarine', origin: (baseRow + 6) * 10 + 2, orientation: 'h' },
    { id: `${p}-submarine-2`, shipClass: 'submarine', origin: (baseRow + 6) * 10 + 4, orientation: 'h' },
    { id: `${p}-submarine-3`, shipClass: 'submarine', origin: (baseRow + 6) * 10 + 6, orientation: 'h' },
  ];
}

function battle(defenderGadgets: ('reinforcedHull' | never)[] = []): GameState {
  let state = createGame({
    id: 'season-test',
    seed: 99,
    players: [
      { id: 'a', displayName: 'A' },
      { id: 'b', displayName: 'B' },
    ],
  });

  for (const slot of [0, 1] as PlayerSlot[]) {
    const result = applyAction(state, {
      type: 'placeFleet',
      player: slot,
      ships: fleetFor(slot, slot === 0 ? 0 : 1),
      mines: [],
      decoys: [],
      gadgets: slot === 1 ? defenderGadgets : [],
    });
    expect(result.error).toBeUndefined();
    state = result.state;
  }
  return state;
}

/** Fires at a cell as the given player, asserting the move was legal. */
function fire(state: GameState, player: PlayerSlot, cell: number): GameState {
  const result = applyAction(state, { type: 'fire', player, cell });
  expect(result.error).toBeUndefined();
  return result.state;
}

/**
 * Rows 8 and 9 are open water on both boards, so a shot there is guaranteed to
 * miss — which is how a test hands the turn over without disturbing a hull it
 * is about to make assertions about. Each player walks its own row so no cell
 * is ever fired at twice.
 */
function makeMisser() {
  const next: Record<PlayerSlot, number> = { 0: 80, 1: 90 };
  return function miss(state: GameState, player: PlayerSlot): GameState {
    return fire(state, player, next[player]++);
  };
}

/** Trades misses until it is `player`'s turn, banking a little energy on the way. */
function handTurnTo(
  state: GameState,
  player: PlayerSlot,
  miss: ReturnType<typeof makeMisser>,
): GameState {
  let current = state;
  let guard = 0;
  while (current.activePlayer !== player && guard++ < 8) {
    current = miss(current, current.activePlayer);
  }
  return current;
}

/** Trades `rounds` full exchanges so both sides can afford something. */
function bankEnergy(
  state: GameState,
  rounds: number,
  miss: ReturnType<typeof makeMisser>,
): GameState {
  let current = state;
  for (let i = 0; i < rounds * 2; i++) {
    current = miss(current, current.activePlayer);
  }
  return current;
}

describe('season gating', () => {
  it('offers the season ability while the season runs', () => {
    expect(seasonUnlocked(ACTIVE_SEASON)).toBe(true);
    expect(availableAbilityIds([])).toContain('cloakShield');
  });

  it('hides abilities from a season that has not started', () => {
    expect(seasonUnlocked(ACTIVE_SEASON + 1)).toBe(false);
  });

  it('always offers base abilities', () => {
    expect(seasonUnlocked(undefined)).toBe(true);
  });
});

describe('cloaking shield', () => {
  it('swallows one hit and reports a miss', () => {
    const miss = makeMisser();
    let state = battle();
    // Slot 1's destroyer sits at row 5, cells 50 and 51.
    const target = 50;

    // Three energy has to be earned first, then the turn handed to slot 1.
    state = bankEnergy(state, 3, miss);
    state = handTurnTo(state, 1, miss);

    const shielded = applyAction(state, {
      type: 'useAbility',
      player: 1,
      ability: 'cloakShield',
      target: { shipId: 'p1-destroyer-0' },
    });
    expect(shielded.error).toBeUndefined();
    state = shielded.state;

    const ship = () => state.players[1].ships.find((s) => s.id === 'p1-destroyer-0')!;
    expect(ship().shieldCharges).toBe(1);

    state = handTurnTo(state, 0, miss);
    const result = applyAction(state, { type: 'fire', player: 0, cell: target });
    expect(result.error).toBeUndefined();
    state = result.state;

    // The attacker is told nothing useful…
    const shot = result.effects.find((e) => e.kind === 'shot');
    expect(shot).toMatchObject({ result: 'miss' });
    expect(state.players[0].intel.marks[target]).toBe('miss');
    // …and the charge is spent, with no damage on the hull.
    expect(ship().shieldCharges).toBe(0);
    expect(ship().hits).toEqual([]);
  });

  it('never lets the attacker see the shield go up', () => {
    const miss = makeMisser();
    let state = battle();
    state = bankEnergy(state, 3, miss);
    state = handTurnTo(state, 1, miss);

    const raised = applyAction(state, {
      type: 'useAbility',
      player: 1,
      ability: 'cloakShield',
      target: { shipId: 'p1-cruiser-0' },
    });

    // The owner sees it; the opponent receives nothing at all.
    expect(projectEffects(raised.effects, 1).some((e) => e.kind === 'shield')).toBe(true);
    expect(projectEffects(raised.effects, 0).some((e) => e.kind === 'shield')).toBe(false);
  });

  it('is capped per match', () => {
    const miss = makeMisser();
    let state = battle();
    // Plenty of energy, so the cap is what stops the third attempt.
    state = bankEnergy(state, 4, miss);

    const errors: (string | undefined)[] = [];
    for (const shipId of ['p1-submarine-0', 'p1-submarine-1', 'p1-submarine-2']) {
      state = handTurnTo(state, 1, miss);
      const result = applyAction(state, {
        type: 'useAbility',
        player: 1,
        ability: 'cloakShield',
        target: { shipId },
      });
      errors.push(result.error);
      if (result.ok) state = result.state;
    }

    expect(errors[0]).toBeUndefined();
    expect(errors[1]).toBeUndefined();
    expect(errors[2]).toBe('ability.noShieldLeft');
    expect(state.players[1].ships.filter((s) => s.shieldCharges > 0)).toHaveLength(2);
  });
});

describe('absorbed hits still sink the ship', () => {
  it('does not make a reinforced hull immortal', () => {
    // The bug this guards: cell A is absorbed and marked as a miss, so it can
    // never be fired at again. Counting only real hits left the hull one cell
    // short forever.
    let state = battle(['reinforcedHull']);

    // Slot 1's first submarine is a single cell at 70.
    const before = state.players[1].ships.find((s) => s.id === 'p1-submarine-0')!;
    expect(before.sunk).toBe(false);

    state = fire(state, 0, 70);

    const after = state.players[1].ships.find((s) => s.id === 'p1-submarine-0')!;
    // One cell, one shot, absorbed — and the boat is still gone.
    expect(after.armorAbsorbed).toBe(1);
    expect(after.sunk).toBe(true);
  });

  it('counts the kill even though the shot reported a miss', () => {
    let state = battle(['reinforcedHull']);
    const result = applyAction(state, { type: 'fire', player: 0, cell: 70 });
    state = result.state;

    expect(result.effects.find((e) => e.kind === 'shot')).toMatchObject({ result: 'miss' });
    expect(result.effects.some((e) => e.kind === 'shipSunk')).toBe(true);
    expect(state.players[0].stats.shipsSunk).toBe(1);
  });

  it('lets a two-cell hull go down after two shots, absorbed or not', () => {
    const miss = makeMisser();
    let state = battle(['reinforcedHull']);

    // Destroyer at 50/51: the first shot is absorbed and reads as a miss…
    state = fire(state, 0, 50);
    state = handTurnTo(state, 0, miss);
    // …the second connects and completes the hull.
    state = fire(state, 0, 51);

    const ship = state.players[1].ships.find((s) => s.id === 'p1-destroyer-0')!;
    expect(ship.sunk).toBe(true);
    expect(ship.armorAbsorbed).toBe(1);
    expect(ship.hits).toEqual([51]);
  });
});
