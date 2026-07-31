/**
 * Balance constants.
 *
 * Every value here is versioned by RULES_VERSION. When you change a number,
 * bump the version — old replays reference their own version so they keep
 * replaying under the rules they were recorded with (ADR-009).
 */

import type { ShipClass, WeatherId } from './types';

export const RULES_VERSION = 2;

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
/**
 * Compensation for moving second (rules v2).
 *
 * Whoever shoots first in Battleship is, on average, one shot ahead for the
 * whole match — and in a game that ends the moment the last cell is hit, that
 * single tempo step decides close games. One extra unit of energy is worth
 * roughly one turn of income, which is exactly the deficit being repaid,
 * without handing the second player an actual advantage.
 */
export const SECOND_PLAYER_ENERGY_BONUS = 1;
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

/**
 * Energy prices.
 *
 * Rules v2 rebalance. The old numbers had artillery at 6 and torpedo at 5,
 * which made artillery unplayable: the torpedo was cheaper AND swept the whole
 * row, so it hit more often *and* revealed where the ship was. Nobody with a
 * spare 6 energy would ever pick the weaker, pricier option.
 *
 * The fix works from both ends — artillery down to 4, torpedo up to 7 and its
 * run capped (see TORPEDO_RANGE) — so the two now trade against each other:
 *
 *   artillery  4  three known cells, you choose exactly where
 *   torpedo    7  six cells from one edge, guaranteed to stop on the first ship
 *
 * Cheap and precise against expensive and searching, which is the decision the
 * energy system is supposed to be about.
 */
export const ABILITY_COSTS = {
  shot: 0,
  radar: 4,
  artillery: 4,
  torpedo: 7,
  recon: 3,
  salvo: 0, // gated by cooldown, not by energy
  dive: 0, // once per submarine
  smoke: 0, // capped per match, see SMOKE_USES_PER_MATCH
  repair: 2, // gadget-granted, still costs energy so it is not free value
  cloakShield: 3, // Season 1
} as const;

/** Hits one raised cloaking shield swallows. */
export const CLOAK_SHIELD_CHARGES = 1;
/**
 * Shields per match.
 *
 * Two, matching the smoke screen. A defensive charge that can be spammed turns
 * the endgame into attrition — the attacker keeps landing hits that do nothing
 * and cannot tell why, which is the least readable failure state the board can
 * be in.
 */
export const CLOAK_SHIELD_USES_PER_MATCH = 2;

export const RADAR_RADIUS = 1; // 3×3
export const RADAR_RADIUS_WITH_CRUISER = 2; // 5×5 while a cruiser survives
export const ARTILLERY_LENGTH = 3;
export const ARTILLERY_LENGTH_HEAVY = 4; // heavyOrdnance gadget
export const RECON_AREA_SIZE = 4; // 4×4 presence check
/**
 * How far a torpedo runs from the edge it enters (rules v2).
 *
 * Six of ten cells. Long enough that one torpedo threatens most of a line,
 * short enough that it cannot sweep an entire row unanswered — and because the
 * entry edge follows which half you clicked, reaching the far side means
 * spending a second torpedo from the other direction.
 */
export const TORPEDO_RANGE = 6;
export const SALVO_SHOTS = 3;
export const SALVO_COOLDOWN_ROUNDS = 7;
export const DIVE_DURATION_ROUNDS = 2;
export const DIVE_DURATION_EVASIVE = 3; // evasiveManeuvers gadget
export const SMOKE_DURATION_ROUNDS = 3;
export const SMOKE_RADIUS = 1;
/**
 * Smoke screens per match (rules v2).
 *
 * Was once per ship — ten of them, each blinding radar over a 3×3 area for
 * three rounds. Chained back to back that is radar switched off for the entire
 * match, which quietly deleted a whole branch of the game for the opponent.
 * Two makes smoke a decision about *when* to hide something.
 */
export const SMOKE_USES_PER_MATCH = 2;

// ─────────────────────────────────────────────────────────────────────────────
// Weather
// ─────────────────────────────────────────────────────────────────────────────

export const WEATHER_INTERVAL_ROUNDS = 5;
export const WEATHER_DURATION_ROUNDS = 3;

/** Relative draw weights. `clear` is heaviest so weather stays an event. */
export const WEATHER_WEIGHTS: Record<WeatherId, number> = {
  clear: 20,
  storm: 12,
  // Dense fog switches off every special ability at once, which punishes the
  // player who saved energy for exactly this moment and rewards nobody. Kept as
  // a rare shock rather than a regular one (rules v2: 8 → 5).
  denseFog: 5,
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
