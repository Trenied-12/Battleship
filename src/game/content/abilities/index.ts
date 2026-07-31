/**
 * Ability registry.
 *
 * ── Adding a Season ability ──────────────────────────────────────────────
 *   1. Write the file (e.g. `seasons/cloakShield.ts`) against AbilityDefinition
 *   2. Add one line below
 *   3. Add its name and description to `src/i18n/de.ts`
 * Engine, hotbar UI, AI and statistics pick it up automatically because they
 * all iterate this map instead of switching on an id (ADR-006).
 */

import type { AbilityContext } from '../../engine/combat';
import type { AbilityId, GadgetId } from '../../engine/types';
import { seasonUnlocked } from '../seasons';
import { artillery, salvo, shot, torpedo } from './attack';
import { dive, repair, smoke } from './defense';
import { radar, recon } from './intel';
import { cloakShield } from './seasons';
import type { AbilityAvailability, AbilityDefinition, AbilityRegistry } from './types';

export const ABILITIES: AbilityRegistry = {
  shot,
  radar,
  artillery,
  torpedo,
  recon,
  salvo,
  dive,
  smoke,
  repair,
  cloakShield,
};

export const ABILITY_IDS = Object.keys(ABILITIES) as AbilityId[];

/** Everything except the free standard shot — the raw hotbar candidates. */
export const SPECIAL_ABILITY_IDS = ABILITY_IDS.filter((id) => id !== 'shot');

/**
 * The abilities a given loadout actually unlocks. Gadget-granted abilities stay
 * out of the hotbar entirely unless the gadget is equipped, so the bar reflects
 * what this player can really do rather than what the game theoretically offers.
 */
export function availableAbilityIds(gadgets: GadgetId[]): AbilityId[] {
  return SPECIAL_ABILITY_IDS.filter((id) => {
    const def = ABILITIES[id];
    if (!seasonUnlocked(def.season)) return false;
    return !def.requiresGadget || gadgets.includes(def.requiresGadget);
  });
}

export function getAbility(id: AbilityId): AbilityDefinition {
  const def = ABILITIES[id];
  if (!def) throw new Error(`Unknown ability: ${id}`);
  return def;
}

/**
 * Full usability check: global weather gates, then energy, then the ability's
 * own requirements. Called by the reducer AND by the UI, so a greyed-out button
 * and a rejected action can never disagree.
 */
export function checkAbility(
  id: AbilityId,
  ctx: AbilityContext,
): AbilityAvailability {
  const def = getAbility(id);

  // An ability from a season that has not started yet does not exist at all.
  if (!seasonUnlocked(def.season)) {
    return { ok: false, reason: 'ability.notInSeason' };
  }

  // Gadget-granted abilities simply do not exist without the gadget.
  if (def.requiresGadget && !ctx.attacker.gadgets.includes(def.requiresGadget)) {
    return { ok: false, reason: 'ability.gadgetMissing' };
  }

  // Dense fog grounds everything except the free shot.
  if (
    id !== 'shot' &&
    ctx.state.weather.current === 'denseFog' &&
    !ctx.attacker.gadgets.includes('stormRider')
  ) {
    return { ok: false, reason: 'ability.blockedByFog' };
  }

  const own = def.available(ctx);
  if (!own.ok) return own;

  if (ctx.attacker.energy < def.cost(ctx)) {
    return { ok: false, reason: 'ability.notEnoughEnergy' };
  }

  return { ok: true };
}

export type { AbilityDefinition, AbilityAvailability } from './types';
