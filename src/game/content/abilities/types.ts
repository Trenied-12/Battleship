/**
 * The contract every ability implements.
 *
 * Adding a Season ability means writing one file against this interface and
 * adding one line to the registry — engine, UI, AI and stats pick it up by
 * iterating the registry (ADR-006).
 */

import type { AbilityContext } from '../../engine/combat';
import type { AbilityId, AbilityTarget, GadgetId } from '../../engine/types';

export type AbilityCategory = 'attack' | 'intel' | 'defense';

export type TargetingMode =
  /** One enemy cell. */
  | 'cell'
  /** One enemy cell plus a horizontal/vertical orientation. */
  | 'line'
  /** Several enemy cells at once. */
  | 'multi'
  /** One of your own ships. */
  | 'ownShip';

export interface AbilityAvailability {
  ok: boolean;
  /** i18n key explaining why not. */
  reason?: string;
}

export interface AbilityDefinition {
  id: AbilityId;
  category: AbilityCategory;
  /** Emoji glyph — cheap, scalable, and no sprite sheet to maintain. */
  icon: string;
  baseCost: number;
  targeting: TargetingMode;
  /** How many cells `multi` targeting expects. */
  targetCount?: number;

  /**
   * Only offered when this gadget is in the player's loadout. Lets a gadget
   * grant an active ability without the hotbar needing to know about gadgets.
   */
  requiresGadget?: GadgetId;

  /**
   * The season that introduced this ability. Absent means it has always been
   * part of the base game.
   *
   * Abilities accumulate rather than rotate out: a player who learned to use
   * last season's tool should not find it gone. The field exists so the hotbar
   * can hide anything from a season that has not started yet.
   */
  season?: number;

  /**
   * Intel abilities leave the turn with the attacker on purpose: energy buys
   * information, attacks buy tempo. Mixing both would make radar unaffordable.
   */
  endsTurn: boolean;

  /** Cost after weather and gadget modifiers. */
  cost(ctx: AbilityContext): number;

  /** Non-energy requirements: cooldowns, a surviving ship, a free charge. */
  available(ctx: AbilityContext): AbilityAvailability;

  /**
   * Bookkeeping on the ACTING player's own side: charges spent, cooldowns armed.
   *
   * Separate from `resolve` because of online play. An attacking client never
   * resolves its own attack — it cannot, the enemy board is not on this
   * machine — so anything hidden inside `resolve` would silently fail to
   * happen for the attacker. `commit` runs on both paths, always, right after
   * the energy is paid.
   *
   * Rule of thumb: touches `ctx.attacker` and nothing else → it belongs here.
   */
  commit?(ctx: AbilityContext, target: AbilityTarget): void;

  /** Applies the ability. Mutates `ctx.state`, appends to `ctx.effects`. */
  resolve(ctx: AbilityContext, target: AbilityTarget): void;
}

export type AbilityRegistry = Record<AbilityId, AbilityDefinition>;
