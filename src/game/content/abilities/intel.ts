/**
 * Reconnaissance abilities: radar and the scouting aircraft.
 *
 * Neither ends the turn — energy buys information, attacks buy tempo. Both
 * return deliberately vague answers: a count, or a yes/no. The whole tension of
 * Battleship 2.0 is that you can narrow the board down without ever being told
 * exactly where anything is.
 */

import { areaCells, clampArea, squareAround, toX, toY } from '../../engine/board';
import {
  ABILITY_COSTS,
  RADAR_RADIUS,
  RADAR_RADIUS_WITH_CRUISER,
  RECON_AREA_SIZE,
  SOLAR_FLARE_MAX_ERROR,
} from '../../engine/constants';
import { nextInt } from '../../engine/rng';
import type { AbilityContext } from '../../engine/combat';
import type { CellIndex } from '../../engine/types';
import type { AbilityDefinition } from './types';

/** Storm doubles the price of every intel ability. */
function intelCost(ctx: AbilityContext, base: number): number {
  let cost = base;
  if (
    ctx.state.weather.current === 'storm' &&
    !ctx.attacker.gadgets.includes('stormRider')
  ) {
    cost *= 2;
  }
  return cost;
}

/** Cells hidden by an active smoke screen on the defender's board. */
function fogged(ctx: AbilityContext): Set<CellIndex> {
  const out = new Set<CellIndex>();
  for (const zone of ctx.defender.fogZones) {
    if (ctx.state.round < zone.until) {
      for (const cell of zone.cells) out.add(cell);
    }
  }
  return out;
}

export const radar: AbilityDefinition = {
  id: 'radar',
  category: 'intel',
  icon: '📡',
  baseCost: ABILITY_COSTS.radar,
  targeting: 'cell',
  endsTurn: false,

  cost(ctx) {
    // sonarPulse pays for the first radar sweep of the match, weather included.
    if (
      ctx.attacker.gadgets.includes('sonarPulse') &&
      !ctx.attacker.gadgetsUsed.includes('sonarPulse')
    ) {
      return 0;
    }
    let base = ABILITY_COSTS.radar;
    if (ctx.attacker.gadgets.includes('efficientRadar')) base -= 1;
    return intelCost(ctx, base);
  },

  available: () => ({ ok: true }),

  // Spending the free sweep is attacker-side bookkeeping: it has to happen even
  // when the defender's client is the one resolving this radar call.
  commit(ctx) {
    if (
      ctx.attacker.gadgets.includes('sonarPulse') &&
      !ctx.attacker.gadgetsUsed.includes('sonarPulse')
    ) {
      ctx.attacker.gadgetsUsed.push('sonarPulse');
    }
  },

  resolve(ctx, target) {
    // A surviving cruiser widens the sweep from 3×3 to 5×5.
    const hasCruiser = ctx.attacker.ships.some(
      (s) => s.shipClass === 'cruiser' && !s.sunk,
    );
    const radius = hasCruiser ? RADAR_RADIUS_WITH_CRUISER : RADAR_RADIUS;
    const scanned = squareAround(target.cell!, radius);

    const smoke = fogged(ctx);
    const visible = scanned.filter((c) => !smoke.has(c));

    if (visible.length === 0) {
      ctx.effects.push({ kind: 'radarBlocked', by: ctx.slot, cells: scanned });
      return;
    }

    // Distinct ships, not occupied cells — the report says "2 Schiffe", never where.
    const shipIds = new Set<string>();
    for (const ship of ctx.defender.ships) {
      if (ship.sunk) continue;
      if (ship.cells.some((c) => visible.includes(c))) shipIds.add(ship.id);
    }

    let count = shipIds.size;
    let unreliable = false;

    // A solar flare scrambles the return; the player is told it is unreliable.
    if (
      ctx.state.weather.current === 'solarFlare' &&
      !ctx.attacker.gadgets.includes('stormRider')
    ) {
      const error = nextInt(ctx.rng, -SOLAR_FLARE_MAX_ERROR, SOLAR_FLARE_MAX_ERROR);
      count = Math.max(0, count + error);
      unreliable = true;
    }

    ctx.attacker.intel.radar.push({
      cells: visible,
      count,
      round: ctx.state.round,
      unreliable,
    });
    ctx.effects.push({
      kind: 'radar',
      by: ctx.slot,
      cells: visible,
      count,
      unreliable,
    });
  },
};

/**
 * Scouting aircraft: covers a much larger area but answers only
 * "at least one ship" or "nothing here". Best used early to eliminate quadrants.
 */
export const recon: AbilityDefinition = {
  id: 'recon',
  category: 'intel',
  icon: '✈️',
  baseCost: ABILITY_COSTS.recon,
  targeting: 'cell',
  endsTurn: false,

  cost: (ctx) => intelCost(ctx, ABILITY_COSTS.recon),
  available: () => ({ ok: true }),

  resolve(ctx, target) {
    const area = clampArea(
      toX(target.cell!),
      toY(target.cell!),
      RECON_AREA_SIZE,
      RECON_AREA_SIZE,
    );
    const cells = areaCells(area);
    const smoke = fogged(ctx);
    const visible = cells.filter((c) => !smoke.has(c));

    const present = ctx.defender.ships.some(
      (ship) => !ship.sunk && ship.cells.some((c) => visible.includes(c)),
    );

    ctx.attacker.intel.recon.push({ area, present, round: ctx.state.round });
    ctx.effects.push({ kind: 'recon', by: ctx.slot, area, present });
  },
};
