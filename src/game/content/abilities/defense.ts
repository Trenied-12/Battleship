/**
 * Defensive abilities that act on your OWN fleet: submarine dive, smoke screen.
 *
 * Both cost a turn rather than energy. That is the intended trade: you buy
 * survival with tempo, which keeps them useful without making energy irrelevant.
 */

import { squareAround } from '../../engine/board';
import {
  ABILITY_COSTS,
  DIVE_DURATION_EVASIVE,
  DIVE_DURATION_ROUNDS,
  SMOKE_DURATION_ROUNDS,
  SMOKE_RADIUS,
  SMOKE_USES_PER_MATCH,
} from '../../engine/constants';
import type { CellIndex } from '../../engine/types';
import type { AbilityDefinition } from './types';

export const dive: AbilityDefinition = {
  id: 'dive',
  category: 'defense',
  icon: '🌊',
  baseCost: ABILITY_COSTS.dive,
  targeting: 'ownShip',
  endsTurn: true,

  cost: () => 0,

  available(ctx) {
    const ready = ctx.attacker.ships.some(
      (s) => s.shipClass === 'submarine' && !s.sunk && !s.abilityUsed,
    );
    return ready ? { ok: true } : { ok: false, reason: 'ability.noSubmarine' };
  },

  resolve(ctx, target) {
    const sub =
      ctx.attacker.ships.find(
        (s) =>
          s.id === target.shipId &&
          s.shipClass === 'submarine' &&
          !s.sunk &&
          !s.abilityUsed,
      ) ??
      // No explicit pick (the AI does this): dive the most exposed submarine.
      ctx.attacker.ships
        .filter((s) => s.shipClass === 'submarine' && !s.sunk && !s.abilityUsed)
        .sort((a, b) => b.hits.length - a.hits.length)[0];

    if (!sub) return;

    const duration = ctx.attacker.gadgets.includes('evasiveManeuvers')
      ? DIVE_DURATION_EVASIVE
      : DIVE_DURATION_ROUNDS;

    sub.abilityUsed = true;
    sub.submergedUntil = ctx.state.round + duration;

    ctx.effects.push({
      kind: 'dive',
      owner: ctx.slot,
      shipId: sub.id,
      until: sub.submergedUntil,
    });
  },
};

/**
 * Smoke screen: a ship blankets its surroundings, blinding enemy radar there.
 * The zone sits on the OWNER's board, because it defends the owner's cells.
 *
 * Capped at SMOKE_USES_PER_MATCH (rules v2). It used to be once per ship, which
 * meant ten screens a match — chained end to end, that was enemy radar switched
 * off from the first round to the last, and a player who had spent gadget slots
 * on radar never found out why it never worked.
 */
export const smoke: AbilityDefinition = {
  id: 'smoke',
  category: 'defense',
  icon: '💨',
  baseCost: ABILITY_COSTS.smoke,
  targeting: 'ownShip',
  endsTurn: true,

  cost: () => 0,

  available(ctx) {
    // The reducer counts every use, so this reads the match total without the
    // ability having to keep a second tally of its own.
    const used = ctx.attacker.stats.abilitiesUsed.smoke ?? 0;
    if (used >= SMOKE_USES_PER_MATCH) {
      return { ok: false, reason: 'ability.noSmokeLeft' };
    }
    const ready = ctx.attacker.ships.some((s) => !s.sunk && !s.abilityUsed);
    return ready ? { ok: true } : { ok: false, reason: 'ability.noSmokeShip' };
  },

  resolve(ctx, target) {
    const ship =
      ctx.attacker.ships.find(
        (s) => s.id === target.shipId && !s.sunk && !s.abilityUsed,
      ) ??
      // Fall back to the ship that has already taken fire — it needs cover most.
      ctx.attacker.ships
        .filter((s) => !s.sunk && !s.abilityUsed)
        .sort((a, b) => b.hits.length - a.hits.length)[0];

    if (!ship) return;

    ship.abilityUsed = true;

    const cells = new Set<CellIndex>();
    for (const cell of ship.cells) {
      for (const around of squareAround(cell, SMOKE_RADIUS)) cells.add(around);
    }

    const until = ctx.state.round + SMOKE_DURATION_ROUNDS;
    ctx.attacker.fogZones.push({ cells: [...cells], until });

    ctx.effects.push({
      kind: 'smoke',
      owner: ctx.slot,
      cells: [...cells],
      until,
    });
  },
};

/**
 * Emergency repair — granted by the `emergencyRepair` gadget, once per match.
 *
 * Patches a single hit on a ship that is still afloat. It cannot raise a wreck:
 * letting a sunk ship come back would invalidate the opponent's whole board
 * reading, which is the one thing a Battleship player must be able to trust.
 */
export const repair: AbilityDefinition = {
  id: 'repair',
  category: 'defense',
  icon: '🔧',
  baseCost: ABILITY_COSTS.repair,
  targeting: 'ownShip',
  endsTurn: true,
  requiresGadget: 'emergencyRepair',

  cost: () => ABILITY_COSTS.repair,

  available(ctx) {
    if (!ctx.attacker.gadgets.includes('emergencyRepair')) {
      return { ok: false, reason: 'ability.gadgetMissing' };
    }
    if (ctx.attacker.gadgetsUsed.includes('emergencyRepair')) {
      return { ok: false, reason: 'ability.chargeSpent' };
    }
    const damaged = ctx.attacker.ships.some((s) => !s.sunk && s.hits.length > 0);
    return damaged ? { ok: true } : { ok: false, reason: 'ability.nothingToRepair' };
  },

  resolve(ctx, target) {
    const ship =
      ctx.attacker.ships.find(
        (s) => s.id === target.shipId && !s.sunk && s.hits.length > 0,
      ) ??
      // Default to the ship closest to sinking.
      ctx.attacker.ships
        .filter((s) => !s.sunk && s.hits.length > 0)
        .sort((a, b) => b.hits.length / b.size - a.hits.length / a.size)[0];

    if (!ship) return;

    const cell = ship.hits.pop()!;
    ctx.attacker.gadgetsUsed.push('emergencyRepair');

    // The opponent's hit marker vanishes, so that water becomes shootable again.
    // Without this, a repaired cell would be permanently immune — the enemy
    // could never re-target it — which would make one gadget worth a whole ship.
    // The disappearing marker also honestly signals "something was repaired here".
    delete ctx.defender.intel.marks[cell];

    ctx.effects.push({ kind: 'repair', owner: ctx.slot, shipId: ship.id, cell });
  },
};
