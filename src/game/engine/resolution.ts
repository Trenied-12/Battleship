/**
 * Applying an outcome that somebody else computed.
 *
 * In an online match neither client may hold the enemy fleet, so neither can
 * resolve its own attacks. The client that owns the targeted board resolves,
 * publishes what happened as an effect list, and this module replays that list
 * on the other side (ARCHITECTURE §4, "Auflösungsprotokoll").
 *
 * The effect stream is already the game's account of what happened — it drives
 * animations, statistics and the battle log. Here it drives state as well,
 * which is why this file stays small: everything it needs is in there.
 *
 * ─── The rule this module must never break ───────────────────────────────────
 * Only mirror bookkeeping that belongs to the side receiving the effects, and
 * only from values the effect actually carries. Anything inferred from the
 * phantom fleet would be a guess, and a guess is a desync.
 */

import { fleetSlots, makeShipId } from './placement';
import type { AbilityContext } from './combat';
import type { AbilityTarget, Effect, PlayerSlot, Ship } from './types';

/**
 * The enemy fleet as it is known before anything is revealed: the correct
 * ships, with the ids and sizes both clients derive identically, and no
 * positions at all.
 *
 * `cells: []` is load-bearing. A dummy layout would let a stray lookup silently
 * succeed against invented positions; an empty hull makes such a bug show up as
 * an obvious miss instead of a plausible lie.
 */
export function phantomFleet(slot: PlayerSlot): Ship[] {
  return fleetSlots().map((entry) => ({
    id: makeShipId(slot, entry.shipClass, entry.index),
    shipClass: entry.shipClass,
    origin: -1,
    orientation: 'h' as const,
    size: entry.size,
    cells: [],
    hits: [],
    sunk: false,
    abilityUsed: false,
    submergedUntil: null,
    lastSalvoRound: null,
    armorAbsorbed: 0,
    shieldCharges: 0,
  }));
}

export interface ResolutionOptions {
  /** Only the free standard shot earns another go — mirrors ImpactOptions. */
  canEarnExtraTurn?: boolean;
  /** The aim of the action, needed to charge the right ship for its one-shot. */
  target?: AbilityTarget;
}

/**
 * Folds an authoritative effect list into the local state.
 *
 * Runs in place of `ability.resolve()` and appends every effect it was given,
 * so the caller's animation and logging path is identical to a locally
 * resolved action.
 */
export function applyResolution(
  ctx: AbilityContext,
  effects: Effect[],
  options: ResolutionOptions = {},
): void {
  const { attacker, defender } = ctx;

  for (const effect of effects) {
    ctx.effects.push(effect);

    switch (effect.kind) {
      // ── An impact on the enemy board ───────────────────────────────────────
      case 'shot': {
        attacker.stats.shotsFired += 1;

        switch (effect.result) {
          case 'hit':
          case 'sunk':
            // 'sunk' also arrives as a shipSunk effect, which marks the rest
            // of the hull. This only covers the cell that was aimed at.
            attacker.intel.marks[effect.cell] = effect.result === 'sunk' ? 'sunk' : 'hit';
            attacker.stats.hits += 1;
            attacker.stats.currentHitStreak += 1;
            attacker.stats.longestHitStreak = Math.max(
              attacker.stats.longestHitStreak,
              attacker.stats.currentHitStreak,
            );
            // The kill is counted on the shipSunk effect instead, because a
            // hull can also go down on an absorbed shot that reports a miss.
            if (options.canEarnExtraTurn) ctx.earnedExtraTurn = true;
            break;

          case 'decoy':
            // Reaching this branch means we ARE the defender watching our own
            // decoy work. The attacker's copy of this effect says 'hit' —
            // projectEffects rewrote it before it ever left this machine.
            attacker.intel.marks[effect.cell] = 'hit';
            attacker.stats.decoysTriggered += 1;
            if (options.canEarnExtraTurn) ctx.earnedExtraTurn = true;
            break;

          default:
            // miss and evaded — both break the streak, neither reveals why.
            attacker.intel.marks[effect.cell] = 'miss';
            attacker.stats.misses += 1;
            attacker.stats.currentHitStreak = 0;
        }
        break;
      }

      // ── The enemy's trap went off under us ─────────────────────────────────
      case 'mine': {
        attacker.intel.marks[effect.cell] = 'mine';
        defender.stats.minesTriggered += 1;

        // Both sides evaluate this from public state and reach the same answer.
        // Whether the turn is actually lost arrives separately, as turnSkipped.
        const swept =
          attacker.gadgets.includes('minesweeper') &&
          !attacker.gadgetsUsed.includes('minesweeper');
        if (swept) attacker.gadgetsUsed.push('minesweeper');
        break;
      }

      // ── A ship went down: the one moment the enemy reveals a hull ──────────
      case 'shipSunk': {
        const ship = defender.ships.find((s) => s.id === effect.shipId);
        if (ship) {
          ship.sunk = true;
          ship.submergedUntil = null;
          ship.shieldCharges = 0;
          // The phantom learns its position now, and only now.
          ship.cells = effect.cells.slice();
          ship.hits = effect.cells.slice();
        }
        for (const cell of effect.cells) attacker.intel.marks[cell] = 'sunk';
        // Counted here rather than on the shot, so an absorbed final shot —
        // which reports a miss — still registers the kill.
        attacker.stats.shipsSunk += 1;
        break;
      }

      case 'turnSkipped':
        ctx.turnEnded = true;
        ctx.earnedExtraTurn = false;
        break;

      // ── Intel: the answer is the whole payload ─────────────────────────────
      case 'radar':
        attacker.intel.radar.push({
          cells: effect.cells.slice(),
          count: effect.count,
          round: ctx.state.round,
          unreliable: effect.unreliable,
        });
        break;

      case 'recon':
        attacker.intel.recon.push({
          area: { ...effect.area },
          present: effect.present,
          round: ctx.state.round,
        });
        break;

      // ── Effects on the acting player's own board ───────────────────────────
      case 'smoke': {
        const owner = ctx.state.players[effect.owner];
        owner.fogZones.push({ cells: effect.cells.slice(), until: effect.until });
        chargeShip(owner.ships, options.target?.shipId);
        break;
      }

      case 'dive': {
        const owner = ctx.state.players[effect.owner];
        const ship = owner.ships.find((s) => s.id === effect.shipId);
        if (ship) {
          ship.submergedUntil = effect.until;
          ship.abilityUsed = true;
        }
        break;
      }

      case 'surface': {
        const ship = ctx.state.players[effect.owner].ships.find(
          (s) => s.id === effect.shipId,
        );
        if (ship) ship.submergedUntil = null;
        break;
      }

      case 'armorAbsorb': {
        const ship = defender.ships.find((s) => s.id === effect.shipId);
        if (ship) ship.armorAbsorbed += 1;
        break;
      }

      case 'shield': {
        // Only ever reaches us for our own ships — projectEffects strips it
        // for the opponent. Mirrored anyway so a future caller cannot end up
        // with a shield that exists on one client and not the other.
        const ship = ctx.state.players[effect.owner].ships.find(
          (s) => s.id === effect.shipId,
        );
        if (ship) ship.shieldCharges = effect.charges;
        break;
      }

      case 'repair': {
        const ship = ctx.state.players[effect.owner].ships.find(
          (s) => s.id === effect.shipId,
        );
        if (ship) {
          ship.hits = ship.hits.filter((c) => c !== effect.cell);
          ship.sunk = false;
        }
        break;
      }

      // torpedoRun draws a line and says nothing the shot effects did not
      // already say. energy, weather, turnChanged, extraTurn and gameOver are
      // the reducer's own business and are recomputed there from public state —
      // they are never part of a published resolution.
      default:
        break;
    }
  }
}

/** Marks a ship's once-per-match charge as spent, when we know which ship. */
function chargeShip(ships: Ship[], shipId: string | undefined): void {
  if (!shipId) return;
  const ship = ships.find((s) => s.id === shipId);
  if (ship) ship.abilityUsed = true;
}
