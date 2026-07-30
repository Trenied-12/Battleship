/**
 * Engine tests.
 *
 * These are the tests that matter most in the whole project: if determinism or
 * fog of war break, replays lie and multiplayer desyncs — and both failures are
 * silent in the UI.
 */

import { describe, expect, it } from 'vitest';
import { applyAction, applyAll } from './reducer';
import { createGame, cloneState } from './state';
import { autoPlaceFleet, autoPlaceLoadout, validateFleet, canPlaceShip } from './placement';
import { createRng } from './rng';
import { projectEffects, projectState } from './projection';
import { fullLine, shipCells, toCell, toLabel, fromLabel } from './board';
import { TOTAL_SHIP_CELLS } from './constants';
import type { GameAction, GameState, PlayerSlot } from './types';

// ── Helpers ──────────────────────────────────────────────────────────────────

function startedGame(seed = 12345): GameState {
  const state = createGame({
    id: 'test',
    seed,
    players: [
      { id: 'a', displayName: 'A' },
      { id: 'b', displayName: 'B', isAI: true },
    ],
  });

  const rng = createRng(seed);
  const actions: GameAction[] = [0, 1].map((slot) => {
    const ships = autoPlaceFleet(rng, slot as PlayerSlot);
    const loadout = autoPlaceLoadout(rng, ships);
    return {
      type: 'placeFleet',
      player: slot as PlayerSlot,
      ships,
      mines: loadout.mines,
      decoys: loadout.decoys,
      gadgets: [],
    };
  });

  return applyAll(state, actions).state;
}

/** Every cell of every ship the given player owns. */
function allShipCells(state: GameState, slot: PlayerSlot): number[] {
  return state.players[slot].ships.flatMap((s) => s.cells);
}

// ── Board geometry ───────────────────────────────────────────────────────────

describe('board', () => {
  it('round-trips labels', () => {
    expect(toLabel(0)).toBe('A1');
    expect(toLabel(47)).toBe('H5');
    expect(toLabel(99)).toBe('J10');
    expect(fromLabel('H5')).toBe(47);
    expect(fromLabel('J10')).toBe(99);
    expect(fromLabel('K1')).toBeNull();
  });

  it('refuses ships that would run off the board', () => {
    expect(shipCells(toCell(7, 0), 4, 'h')).toEqual([]);
    expect(shipCells(toCell(6, 0), 4, 'h')).toHaveLength(4);
  });

  it('builds full rows and columns', () => {
    expect(fullLine(toCell(3, 4), 'h')).toHaveLength(10);
    expect(fullLine(toCell(3, 4), 'v')[0]).toBe(toCell(3, 0));
  });
});

// ── Placement ────────────────────────────────────────────────────────────────

describe('placement', () => {
  it('generates a legal fleet of the right size', () => {
    const rng = createRng(7);
    const fleet = autoPlaceFleet(rng, 0);
    expect(validateFleet(fleet).valid).toBe(true);
    const cells = fleet.flatMap((s) =>
      shipCells(s.origin, { battleship: 4, cruiser: 3, destroyer: 2, submarine: 1 }[s.shipClass], s.orientation),
    );
    expect(cells).toHaveLength(TOTAL_SHIP_CELLS);
    expect(new Set(cells).size).toBe(TOTAL_SHIP_CELLS); // no overlaps
  });

  it('enforces the no-touching rule', () => {
    const existing = [
      { id: 'x', shipClass: 'destroyer' as const, origin: toCell(4, 4), orientation: 'h' as const },
    ];
    // Diagonally adjacent must be rejected.
    expect(canPlaceShip(toCell(3, 3), 'submarine', 'h', existing).valid).toBe(false);
    // Two cells away is fine.
    expect(canPlaceShip(toCell(4, 6), 'submarine', 'h', existing).valid).toBe(true);
  });

  it('rejects a fleet with the wrong composition', () => {
    const rng = createRng(1);
    const fleet = autoPlaceFleet(rng, 0);
    expect(validateFleet(fleet.slice(0, 5)).valid).toBe(false);
  });
});

// ── Determinism: the property everything else rests on ───────────────────────

describe('determinism', () => {
  it('produces identical states from identical seeds and actions', () => {
    const a = startedGame(999);
    const b = startedGame(999);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('replays an action log to exactly the same state', () => {
    let state = startedGame(4242);
    const actions: GameAction[] = [];

    // Fire at cells 0..29 alternating, skipping illegal repeats.
    for (let i = 0; i < 30 && state.phase === 'battle'; i++) {
      const player = state.activePlayer;
      const action: GameAction = { type: 'fire', player, cell: i };
      const result = applyAction(state, action);
      if (!result.ok) continue;
      actions.push(action);
      state = result.state;
    }

    const replayed = applyAll(startedGame(4242), actions).state;
    expect(JSON.stringify(replayed)).toBe(JSON.stringify(state));
  });

  it('never mutates the state passed in', () => {
    const state = startedGame(5);
    const snapshot = JSON.stringify(state);
    applyAction(state, { type: 'fire', player: state.activePlayer, cell: 55 });
    expect(JSON.stringify(state)).toBe(snapshot);
  });
});

// ── Core rules ───────────────────────────────────────────────────────────────

describe('rules', () => {
  it('starts in placement and moves to battle once both fleets are ready', () => {
    const fresh = createGame({
      id: 't',
      seed: 1,
      players: [{ id: 'a', displayName: 'A' }, { id: 'b', displayName: 'B' }],
    });
    expect(fresh.phase).toBe('placement');
    expect(startedGame().phase).toBe('battle');
  });

  it('rejects acting out of turn', () => {
    const state = startedGame();
    const wrongPlayer = state.activePlayer === 0 ? 1 : 0;
    const result = applyAction(state, { type: 'fire', player: wrongPlayer as PlayerSlot, cell: 0 });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('error.notYourTurn');
  });

  it('rejects firing at the same cell twice', () => {
    let state = startedGame();
    // Find a cell that misses so the turn passes back and forth predictably.
    const first = applyAction(state, { type: 'fire', player: state.activePlayer, cell: 0 });
    state = first.state;
    const repeat = applyAction(state, { type: 'fire', player: state.players[0].slot, cell: 0 });
    expect(repeat.ok).toBe(false);
  });

  it('grants +1 energy per turn and charges for abilities', () => {
    let state = startedGame();
    expect(state.players[0].energy).toBe(1); // granted on entering battle

    // Miss repeatedly until player 0 has banked enough for radar.
    let guard = 0;
    while (state.players[0].energy < 4 && guard++ < 200 && state.phase === 'battle') {
      const player = state.activePlayer;
      const free = [...Array(100).keys()].find(
        (c) => !state.players[player].intel.marks[c],
      )!;
      const result = applyAction(state, { type: 'fire', player, cell: free });
      if (result.ok) state = result.state;
    }

    const before = state.players[0].energy;
    if (state.activePlayer === 0 && before >= 4) {
      const radar = applyAction(state, {
        type: 'useAbility',
        player: 0,
        ability: 'radar',
        target: { cell: toCell(4, 4) },
      });
      expect(radar.ok).toBe(true);
      expect(radar.state.players[0].energy).toBe(before - 4);
      // Intel does not end the turn.
      expect(radar.state.activePlayer).toBe(0);
    }
  });

  it('ends the match when the last ship goes down', () => {
    let state = startedGame(31337);
    const targets = allShipCells(state, 1);

    for (const cell of targets) {
      if (state.phase !== 'battle') break;
      // Force player 0 to be active by resigning turn control via direct action.
      if (state.activePlayer !== 0) {
        const free = [...Array(100).keys()].find(
          (c) => !state.players[1].intel.marks[c],
        )!;
        const filler = applyAction(state, { type: 'fire', player: 1, cell: free });
        if (filler.ok) state = filler.state;
        if (state.activePlayer !== 0) continue;
      }
      const result = applyAction(state, { type: 'fire', player: 0, cell });
      if (result.ok) state = result.state;
    }

    expect(state.phase).toBe('finished');
    expect(state.winner).toBe(0);
    expect(state.endReason).toBe('fleetDestroyed');
  });

  it('awards an extra turn on a hit', () => {
    const state = startedGame(77);
    const hitCell = allShipCells(state, 1)[0];
    const result = applyAction(state, { type: 'fire', player: 0, cell: hitCell });
    expect(result.ok).toBe(true);
    expect(result.state.activePlayer).toBe(0);
    expect(result.effects.some((e) => e.kind === 'extraTurn')).toBe(true);
  });

  it('hands the turn over on a miss', () => {
    const state = startedGame(77);
    const shipCellSet = new Set(allShipCells(state, 1));
    const mineSet = new Set(state.players[1].mines);
    const decoySet = new Set(state.players[1].decoys);
    const water = [...Array(100).keys()].find(
      (c) => !shipCellSet.has(c) && !mineSet.has(c) && !decoySet.has(c),
    )!;
    const result = applyAction(state, { type: 'fire', player: 0, cell: water });
    expect(result.state.activePlayer).toBe(1);
  });

  it('makes a mine cost the attacker their turn', () => {
    const state = startedGame(2024);
    const mine = state.players[1].mines[0];
    const result = applyAction(state, { type: 'fire', player: 0, cell: mine });
    expect(result.ok).toBe(true);
    expect(result.effects.some((e) => e.kind === 'mine')).toBe(true);
    expect(result.state.activePlayer).toBe(1);
    expect(result.state.players[1].mines).not.toContain(mine);
  });

  it('reports a decoy as a hit that damages nothing', () => {
    const state = startedGame(2024);
    const decoy = state.players[1].decoys[0];
    const result = applyAction(state, { type: 'fire', player: 0, cell: decoy });
    const shotEffect = result.effects.find((e) => e.kind === 'shot');
    expect(shotEffect).toMatchObject({ result: 'decoy' });
    // No ship took damage.
    expect(result.state.players[1].ships.every((s) => s.hits.length === 0)).toBe(true);
  });
});

// ── Fog of war ───────────────────────────────────────────────────────────────

describe('fog of war', () => {
  it('hides unsunk enemy ships from the projection', () => {
    const state = startedGame();
    const view = projectState(state, 0);
    const serialised = JSON.stringify(view.opponent);
    // No enemy hull position may appear anywhere in the projected opponent.
    for (const cell of allShipCells(state, 1)) {
      expect(serialised).not.toContain(`"origin":${cell}`);
    }
    expect(view.opponent.shipsRemaining).toBe(10);
  });

  it('tells the attacker a decoy was a hit, and the defender the truth', () => {
    const state = startedGame(2024);
    const decoy = state.players[1].decoys[0];
    const { effects } = applyAction(state, { type: 'fire', player: 0, cell: decoy });

    const attackerSees = projectEffects(effects, 0).find((e) => e.kind === 'shot');
    const defenderSees = projectEffects(effects, 1).find((e) => e.kind === 'shot');

    expect(attackerSees).toMatchObject({ result: 'hit' });
    expect(defenderSees).toMatchObject({ result: 'decoy' });
  });

  it('hides armour absorption from the attacker', () => {
    const effects = [
      { kind: 'armorAbsorb' as const, owner: 1 as PlayerSlot, shipId: 's', cell: 5 },
    ];
    expect(projectEffects(effects, 0)).toHaveLength(0);
    expect(projectEffects(effects, 1)).toHaveLength(1);
  });
});

// ── Cloning ──────────────────────────────────────────────────────────────────

describe('cloneState', () => {
  it('produces an independent deep copy', () => {
    const state = startedGame();
    const copy = cloneState(state);
    copy.players[0].ships[0].hits.push(99);
    copy.players[0].intel.marks[1] = 'hit';
    expect(state.players[0].ships[0].hits).not.toContain(99);
    expect(state.players[0].intel.marks[1]).toBeUndefined();
  });
});
