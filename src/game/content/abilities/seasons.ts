/**
 * Season abilities.
 *
 * The first real test of the claim ADR-006 makes: a new ability should be one
 * file plus one registry line, with the engine, the hotbar, the AI, the codex
 * and the statistics picking it up on their own. This file is that test.
 *
 * ── Season 1: Tarnschild (cloaking shield) ───────────────────────────────────
 * Three energy puts a charge on one of your ships. The next hit that ship takes
 * is swallowed — the attacker is told "miss" and learns nothing.
 *
 * Why it is a charge on a ship rather than a board-wide effect: the interesting
 * decision is *which* ship. Spend it on the battleship, which is easiest to
 * find and worth the most, or on the last submarine that is keeping you alive?
 */

import {
  ABILITY_COSTS,
  CLOAK_SHIELD_CHARGES,
  CLOAK_SHIELD_USES_PER_MATCH,
} from '../../engine/constants';
import type { AbilityDefinition } from './types';

export const cloakShield: AbilityDefinition = {
  id: 'cloakShield',
  category: 'defense',
  icon: '🛡️',
  baseCost: ABILITY_COSTS.cloakShield,
  targeting: 'ownShip',
  season: 1,
  endsTurn: true,

  cost: () => ABILITY_COSTS.cloakShield,

  available(ctx) {
    // The reducer counts every use, so the match cap needs no separate tally.
    const used = ctx.attacker.stats.abilitiesUsed.cloakShield ?? 0;
    if (used >= CLOAK_SHIELD_USES_PER_MATCH) {
      return { ok: false, reason: 'ability.noShieldLeft' };
    }
    // Stacking a second charge on an already shielded ship would waste it.
    const eligible = ctx.attacker.ships.some((s) => !s.sunk && s.shieldCharges === 0);
    return eligible ? { ok: true } : { ok: false, reason: 'ability.noShieldTarget' };
  },

  resolve(ctx, target) {
    const ship =
      ctx.attacker.ships.find(
        (s) => s.id === target.shipId && !s.sunk && s.shieldCharges === 0,
      ) ??
      // No pick, or an impossible one: shield whatever is closest to sinking.
      // That is the ship the player would almost always have chosen anyway.
      ctx.attacker.ships
        .filter((s) => !s.sunk && s.shieldCharges === 0)
        .sort((a, b) => b.hits.length / b.size - a.hits.length / a.size)[0];

    if (!ship) return;

    ship.shieldCharges = CLOAK_SHIELD_CHARGES;
    ctx.effects.push({
      kind: 'shield',
      owner: ctx.slot,
      shipId: ship.id,
      charges: ship.shieldCharges,
    });
  },
};
