/**
 * Gadget registry.
 *
 * Gadgets are unlocked with coins earned from matches, but a player may only
 * bring THREE into any match (GADGET_LOADOUT_SIZE). Owning more widens your
 * options, never your power — that is the whole no-pay-to-win guarantee, and it
 * is enforced in the engine, not merely in the shop UI.
 *
 * Implementation note: each gadget's mechanical effect is read at the point it
 * matters (`gadgets.includes('reinforcedHull')` in combat.ts, `efficientRadar`
 * in intel.ts, and so on) rather than through a hook table. With effects this
 * small and this scattered, an inline check that greps to its call site is
 * easier to reason about than indirection through a registry callback. The
 * registry stays the single source of truth for what EXISTS, costs and unlocks.
 */

import type { GadgetId } from '../../engine/types';

export type GadgetCategory = 'offense' | 'defense' | 'intel' | 'economy';

export interface GadgetDefinition {
  id: GadgetId;
  icon: string;
  category: GadgetCategory;
  /** Coin price in the shop. 0 = owned from the start. */
  price: number;
  /** Account level required before it can be bought. */
  requiredLevel: number;
}

export const GADGETS: Record<GadgetId, GadgetDefinition> = {
  // ── Starter set: everyone owns these, so a new account has real choices ──
  extraMine: { id: 'extraMine', icon: '💣', category: 'defense', price: 0, requiredLevel: 1 },
  efficientRadar: { id: 'efficientRadar', icon: '📶', category: 'intel', price: 0, requiredLevel: 1 },
  heavyOrdnance: { id: 'heavyOrdnance', icon: '💥', category: 'offense', price: 0, requiredLevel: 1 },

  // ── Unlockable ──
  extraDecoy: { id: 'extraDecoy', icon: '🎭', category: 'defense', price: 300, requiredLevel: 2 },
  rapidCharge: { id: 'rapidCharge', icon: '⚡', category: 'economy', price: 500, requiredLevel: 3 },
  minesweeper: { id: 'minesweeper', icon: '🧲', category: 'defense', price: 500, requiredLevel: 3 },
  sonarPulse: { id: 'sonarPulse', icon: '🔊', category: 'intel', price: 700, requiredLevel: 4 },
  reinforcedHull: { id: 'reinforcedHull', icon: '🛡️', category: 'defense', price: 800, requiredLevel: 5 },
  evasiveManeuvers: { id: 'evasiveManeuvers', icon: '🌀', category: 'defense', price: 900, requiredLevel: 6 },
  spotter: { id: 'spotter', icon: '🔭', category: 'intel', price: 1000, requiredLevel: 7 },
  emergencyRepair: { id: 'emergencyRepair', icon: '🔧', category: 'defense', price: 1200, requiredLevel: 8 },
  stormRider: { id: 'stormRider', icon: '🧭', category: 'economy', price: 1500, requiredLevel: 10 },
};

export const GADGET_IDS = Object.keys(GADGETS) as GadgetId[];

/** Owned by every account from the first launch. */
export const STARTER_GADGETS: GadgetId[] = GADGET_IDS.filter(
  (id) => GADGETS[id].price === 0,
);

export function getGadget(id: GadgetId): GadgetDefinition {
  return GADGETS[id];
}
