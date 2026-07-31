/**
 * Fleet placement: validation and automatic layout.
 *
 * Placement is where most rule violations would sneak in, so validation is
 * exhaustive and returns i18n keys rather than sentences — the UI decides how
 * to phrase them.
 */

import {
  ALL_CELLS,
  isOnBoard,
  shipCells,
  surroundingCells,
} from './board';
import {
  DECOYS_PER_PLAYER,
  FLEET_TEMPLATE,
  MINES_PER_PLAYER,
  SHIPS_MAY_TOUCH,
  SHIP_SIZES,
} from './constants';
import { nextInt, pick, shuffle } from './rng';
import type {
  CellIndex,
  Orientation,
  PlacedShip,
  RngState,
  Ship,
} from './types';

export interface PlacementValidation {
  valid: boolean;
  /** i18n key, present when `valid` is false. */
  error?: string;
  /** Cells responsible for the failure, so the UI can highlight them. */
  offending?: CellIndex[];
}

/** The exact fleet a player must field, expanded into individual slots. */
export function fleetSlots(): { shipClass: PlacedShip['shipClass']; size: number; index: number }[] {
  const slots: { shipClass: PlacedShip['shipClass']; size: number; index: number }[] = [];
  for (const entry of FLEET_TEMPLATE) {
    for (let i = 0; i < entry.count; i++) {
      slots.push({ shipClass: entry.shipClass, size: entry.size, index: i });
    }
  }
  return slots;
}

export function makeShipId(
  slot: 0 | 1,
  shipClass: PlacedShip['shipClass'],
  index: number,
): string {
  return `p${slot}-${shipClass}-${index}`;
}

/**
 * Can this single ship sit here, given the ships already placed?
 * `ignoreId` lets the UI re-validate a ship that is being dragged.
 */
export function canPlaceShip(
  origin: CellIndex,
  shipClass: PlacedShip['shipClass'],
  orientation: Orientation,
  existing: PlacedShip[],
  ignoreId?: string,
): PlacementValidation {
  const size = SHIP_SIZES[shipClass];
  const cells = shipCells(origin, size, orientation);
  if (cells.length === 0) {
    return { valid: false, error: 'placement.offBoard' };
  }

  const blocked = new Set<CellIndex>();
  for (const other of existing) {
    if (other.id === ignoreId) continue;
    const otherCells = shipCells(
      other.origin,
      SHIP_SIZES[other.shipClass],
      other.orientation,
    );
    for (const cell of otherCells) {
      blocked.add(cell);
      if (!SHIPS_MAY_TOUCH) {
        for (const around of surroundingCells(cell)) blocked.add(around);
      }
    }
  }

  const offending = cells.filter((cell) => blocked.has(cell));
  if (offending.length > 0) {
    return {
      valid: false,
      error: SHIPS_MAY_TOUCH ? 'placement.overlap' : 'placement.tooClose',
      offending,
    };
  }

  return { valid: true };
}

/** Validates a complete fleet — composition, bounds, spacing. */
export function validateFleet(ships: PlacedShip[]): PlacementValidation {
  const required = fleetSlots();
  if (ships.length !== required.length) {
    return { valid: false, error: 'placement.incompleteFleet' };
  }

  // Composition must match the template exactly — no swapping a sub for a cruiser.
  const counts = new Map<string, number>();
  for (const ship of ships) {
    counts.set(ship.shipClass, (counts.get(ship.shipClass) ?? 0) + 1);
  }
  for (const entry of FLEET_TEMPLATE) {
    if ((counts.get(entry.shipClass) ?? 0) !== entry.count) {
      return { valid: false, error: 'placement.wrongComposition' };
    }
  }

  const ids = new Set(ships.map((s) => s.id));
  if (ids.size !== ships.length) {
    return { valid: false, error: 'placement.duplicateId' };
  }

  // Re-run the pairwise check by placing each ship against its predecessors.
  const placed: PlacedShip[] = [];
  for (const ship of ships) {
    const check = canPlaceShip(
      ship.origin,
      ship.shipClass,
      ship.orientation,
      placed,
    );
    if (!check.valid) return check;
    placed.push(ship);
  }

  return { valid: true };
}

/** Mines and decoys must sit on free water, not on your own hull. */
export function validateLoadoutCells(
  ships: PlacedShip[],
  mines: CellIndex[],
  decoys: CellIndex[],
  maxMines = MINES_PER_PLAYER,
  maxDecoys = DECOYS_PER_PLAYER,
): PlacementValidation {
  if (mines.length > maxMines) return { valid: false, error: 'placement.tooManyMines' };
  if (decoys.length > maxDecoys) return { valid: false, error: 'placement.tooManyDecoys' };

  const all = [...mines, ...decoys];
  if (all.some((cell) => !isOnBoard(cell))) {
    return { valid: false, error: 'placement.offBoard' };
  }
  if (new Set(all).size !== all.length) {
    return { valid: false, error: 'placement.overlappingLoadout' };
  }

  const hull = new Set<CellIndex>();
  for (const ship of ships) {
    for (const cell of shipCells(
      ship.origin,
      SHIP_SIZES[ship.shipClass],
      ship.orientation,
    )) {
      hull.add(cell);
    }
  }
  const offending = all.filter((cell) => hull.has(cell));
  if (offending.length > 0) {
    return { valid: false, error: 'placement.onOwnShip', offending };
  }

  return { valid: true };
}

/**
 * Random legal fleet layout.
 *
 * Places the largest ships first — with the no-touching rule, a board that is
 * already peppered with submarines can leave no room for the battleship. Large
 * first makes a retry practically never necessary.
 */
export function autoPlaceFleet(rng: RngState, slot: 0 | 1): PlacedShip[] {
  const slots = fleetSlots().sort((a, b) => b.size - a.size);

  for (let attempt = 0; attempt < 200; attempt++) {
    const placed: PlacedShip[] = [];
    let failed = false;

    for (const shipSlot of slots) {
      const candidates = shuffle(rng, ALL_CELLS);
      let done = false;

      for (const origin of candidates) {
        const orientation: Orientation = nextInt(rng, 0, 1) === 0 ? 'h' : 'v';
        // Try the drawn orientation first, then the other one.
        for (const o of [orientation, orientation === 'h' ? 'v' : 'h'] as const) {
          if (canPlaceShip(origin, shipSlot.shipClass, o, placed).valid) {
            placed.push({
              id: makeShipId(slot, shipSlot.shipClass, shipSlot.index),
              shipClass: shipSlot.shipClass,
              origin,
              orientation: o,
            });
            done = true;
            break;
          }
        }
        if (done) break;
      }

      if (!done) {
        failed = true;
        break;
      }
    }

    if (!failed) return placed;
  }

  // Unreachable in practice; throwing beats silently returning an illegal fleet.
  throw new Error('autoPlaceFleet: no legal layout found after 200 attempts');
}

/** Random free water cells for mines and decoys. */
export function autoPlaceLoadout(
  rng: RngState,
  ships: PlacedShip[],
  mineCount = MINES_PER_PLAYER,
  decoyCount = DECOYS_PER_PLAYER,
): { mines: CellIndex[]; decoys: CellIndex[] } {
  const blocked = new Set<CellIndex>();
  for (const ship of ships) {
    for (const cell of shipCells(
      ship.origin,
      SHIP_SIZES[ship.shipClass],
      ship.orientation,
    )) {
      blocked.add(cell);
    }
  }

  const free = shuffle(
    rng,
    ALL_CELLS.filter((c) => !blocked.has(c)),
  );
  return {
    mines: free.slice(0, mineCount),
    decoys: free.slice(mineCount, mineCount + decoyCount),
  };
}

/** Expands a placed ship into its live match representation. */
export function hydrateShip(placed: PlacedShip): Ship {
  const size = SHIP_SIZES[placed.shipClass];
  return {
    ...placed,
    size,
    cells: shipCells(placed.origin, size, placed.orientation),
    hits: [],
    sunk: false,
    abilityUsed: false,
    submergedUntil: null,
    lastSalvoRound: null,
    armorAbsorbed: 0,
    shieldCharges: 0,
  };
}

/** A ship rotated in place, or null when it would not fit. */
export function rotated(
  ship: PlacedShip,
  existing: PlacedShip[],
): PlacedShip | null {
  const orientation: Orientation = ship.orientation === 'h' ? 'v' : 'h';
  const candidate = { ...ship, orientation };
  if (canPlaceShip(ship.origin, ship.shipClass, orientation, existing, ship.id).valid) {
    return candidate;
  }
  // Nudge back onto the board if the rotation only overhangs the edge.
  const size = SHIP_SIZES[ship.shipClass];
  for (let shift = 1; shift < size; shift++) {
    const origin =
      orientation === 'v'
        ? ship.origin - shift * 10
        : ship.origin - shift;
    if (
      isOnBoard(origin) &&
      canPlaceShip(origin, ship.shipClass, orientation, existing, ship.id).valid
    ) {
      return { ...candidate, origin };
    }
  }
  return null;
}

/** Picks a random legal cell, used by the AI and the "surprise me" button. */
export function randomFreeCell(rng: RngState, taken: Set<CellIndex>): CellIndex {
  const free = ALL_CELLS.filter((c) => !taken.has(c));
  return pick(rng, free);
}
