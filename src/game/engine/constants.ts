/**
 * Balance constants.
 *
 * Every value here is versioned by RULES_VERSION. When you change a number,
 * bump the version — old replays reference their own version so they keep
 * replaying under the rules they were recorded with (ADR-009).
 */

import type { ShipClass, WeatherId } from './types';

export const RULES_VERSION = 1;

export const BOARD_SIZE = 10;
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE;

// ─────────────────────────────────────────────────────────────────────────────
// Fleet composition — 20 of 100 cells are occupied.
// ─────────────────────────────────────────────────────────────────────────────

export interface FleetEntry {
  shipClass: ShipClass;
  size: number;
  count: number;
}

export const FLEET_TEMPLATE: readonly FleetEntry[] = [
  { shipClass: 'battleship', size: 4, count: 1 },
  { shipClass: 'cruiser', size: 3, count: 2 },
  { shipClass: 'destroyer', size: 2, count: 3 },
  { shipClass: 'submarine', size: 1, count: 4 },
] as const;

export const SHIP_SIZES: Record<ShipClass, number> = {
  battleship: 4,
  cruiser: 3,
  destroyer: 2,
  submarine: 1,
};

/** Total ship cells per player — the number of hits needed for a perfect win. */
export const TOTAL_SHIP_CELLS = FLEET_TEMPLATE.reduce(
  (sum, e) => sum + e.size * e.count,
  0,
);

/**
 * Ships may not touch, not even diagonally.
 * This is the standard German tournament rule and it matters a lot for the AI:
 * with touching allowed, probability-density targeting becomes far weaker.
 */
export const SHIPS_MAY_TOUCH = false;

// ─────────────────────────────────────────────────────────────────────────────
// Energy
// ─────────────────────────────────────────────────────────────────────────────

export const ENERGY_PER_TURN = 1;
export const ENERGY_START = 0;
/** Hoarding forever would make late game degenerate; the cap forces spending. */
export const ENERGY_MAX = 15;

// ─────────────────────────────────────────────────────────────────────────────
// Pre-match loadout
// ─────────────────────────────────────────────────────────────────────────────

export const MINES_PER_PLAYER = 2;
export const DECOYS_PER_PLAYER = 1;
/** Fixed at 3 regardless of how many gadgets a player owns — no pay-to-win. */
export const GADGET_LOADOUT_SIZE = 3;

// ─────────────────────────────────────────────────────────────────────────────
// Turn flow
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A hit grants another shot — the classic "Treffer, weiter schießen" rule.
 * Deliberately limited to the free standard shot: chaining extra turns off
 * artillery or salvo would let one lucky round end the match.
 */
export const EXTRA_TURN_ON_HIT = true;

// ─────────────────────────────────────────────────────────────────────────────
// Ability tuning
// ─────────────────────────────────────────────────────────────────────────────

export const ABILITY_COSTS = {
  shot: 0,
  radar: 4,
  artillery: 6,
  torpedo: 5,
  recon: 3,
  salvo: 0, // gated by cooldown, not by energy
  dive: 0, // once per submarine
  smoke: 0, // once per ship
  repair: 2, // gadget-granted, still costs energy so it is not free value
} as const;

export const RADAR_RADIUS = 1; // 3×3
export const RADAR_RADIUS_WITH_CRUISER = 2; // 5×5 while a cruiser survives
export const ARTILLERY_LENGTH = 3;
export const ARTILLERY_LENGTH_HEAVY = 4; // heavyOrdnance gadget
export const RECON_AREA_SIZE = 4; // 4×4 presence check
export const SALVO_SHOTS = 3;
export const SALVO_COOLDOWN_ROUNDS = 8;
export const DIVE_DURATION_ROUNDS = 2;
export const DIVE_DURATION_EVASIVE = 3; // evasiveManeuvers gadget
export const SMOKE_DURATION_ROUNDS = 3;
export const SMOKE_RADIUS = 1;

// ─────────────────────────────────────────────────────────────────────────────
// Weather
// ─────────────────────────────────────────────────────────────────────────────

export const WEATHER_INTERVAL_ROUNDS = 5;
export const WEATHER_DURATION_ROUNDS = 3;

/** Relative draw weights. `clear` is heaviest so weather stays an event. */
export const WEATHER_WEIGHTS: Record<WeatherId, number> = {
  clear: 20,
  storm: 12,
  denseFog: 8,
  thunderstorm: 6,
  highSeas: 10,
  deadCalm: 10,
  solarFlare: 8,
  crosswind: 10,
};

/** Chance a shot drifts to a neighbouring cell during high seas. */
export const HIGH_SEAS_DRIFT_CHANCE = 0.25;
export const DEAD_CALM_BONUS_ENERGY = 1;
export const SOLAR_FLARE_MAX_ERROR = 1;

// ─────────────────────────────────────────────────────────────────────────────
// Progression
// ─────────────────────────────────────────────────────────────────────────────

export const COINS_PER_WIN = 100;
export const COINS_PER_LOSS = 25;
export const COINS_PERFECT_WIN_BONUS = 50;
export const XP_PER_WIN = 120;
export const XP_PER_LOSS = 40;
export const ELO_K_FACTOR = 32;
export const ELO_START = 1000;
