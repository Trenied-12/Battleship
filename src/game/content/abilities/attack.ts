/**
 * Attacking abilities: standard shot, artillery, torpedo, battleship salvo.
 *
 * All of them delegate the actual impact to `resolveImpact`, so mines, decoys,
 * submerged submarines and armour behave identically no matter what fired.
 */

import { fullLine, lineFrom, toX, toY } from '../../engine/board';
import { isResolved, resolveImpact } from '../../engine/combat';
import {
  ABILITY_COSTS,
  ARTILLERY_LENGTH,
  ARTILLERY_LENGTH_HEAVY,
  BOARD_SIZE,
  SALVO_COOLDOWN_ROUNDS,
  SALVO_SHOTS,
  TORPEDO_RANGE,
} from '../../engine/constants';
import type { CellIndex } from '../../engine/types';
import type { AbilityDefinition } from './types';

/** Ordnance is grounded by crosswind; the free shot never is. */
function crosswindGrounded(weather: string, stormRider: boolean): boolean {
  return weather === 'crosswind' && !stormRider;
}

export const shot: AbilityDefinition = {
  id: 'shot',
  category: 'attack',
  icon: '🎯',
  baseCost: ABILITY_COSTS.shot,
  targeting: 'cell',
  endsTurn: true,

  cost: () => 0,
  available: () => ({ ok: true }),

  resolve(ctx, target) {
    const cell = target.cell!;
    resolveImpact(ctx, cell, { allowDrift: true, canEarnExtraTurn: true });
  },
};

export const artillery: AbilityDefinition = {
  id: 'artillery',
  category: 'attack',
  icon: '💥',
  baseCost: ABILITY_COSTS.artillery,
  targeting: 'line',
  endsTurn: true,

  cost: () => ABILITY_COSTS.artillery,

  available(ctx) {
    if (
      crosswindGrounded(
        ctx.state.weather.current,
        ctx.attacker.gadgets.includes('stormRider'),
      )
    ) {
      return { ok: false, reason: 'ability.groundedByCrosswind' };
    }
    return { ok: true };
  },

  resolve(ctx, target) {
    const length = ctx.attacker.gadgets.includes('heavyOrdnance')
      ? ARTILLERY_LENGTH_HEAVY
      : ARTILLERY_LENGTH;
    const cells = lineFrom(target.cell!, length, target.orientation ?? 'h');
    for (const cell of cells) {
      resolveImpact(ctx, cell, { skipResolved: true });
      if (ctx.turnEnded) break; // a mine cuts the barrage short
    }
  },
};

/**
 * Torpedo: runs along a row or column and detonates on the first ship it meets.
 *
 * It enters from the board edge on the side of the cell you picked — click the
 * left half of a row and it comes in from the left. That gives directional
 * control with a single click and no extra UI.
 *
 * The run is capped at TORPEDO_RANGE cells (rules v2). Before that it crossed
 * the whole board, which made it a strictly better artillery for less energy:
 * a near-guaranteed hit that also reported exactly where the ship was sitting.
 */
export const torpedo: AbilityDefinition = {
  id: 'torpedo',
  category: 'attack',
  icon: '🚀',
  baseCost: ABILITY_COSTS.torpedo,
  targeting: 'line',
  endsTurn: true,

  cost: () => ABILITY_COSTS.torpedo,

  available(ctx) {
    if (
      crosswindGrounded(
        ctx.state.weather.current,
        ctx.attacker.gadgets.includes('stormRider'),
      )
    ) {
      return { ok: false, reason: 'ability.groundedByCrosswind' };
    }
    return { ok: true };
  },

  resolve(ctx, target) {
    const orientation = target.orientation ?? 'h';
    const path = torpedoPath(target.cell!, orientation);

    let stoppedAt: CellIndex | null = null;
    const travelled: CellIndex[] = [];

    for (const cell of path) {
      travelled.push(cell);
      // Water the attacker already cleared cannot hide anything — pass through.
      if (isResolved(ctx.attacker, cell)) continue;

      const result = resolveImpact(ctx, cell, {});
      if (result === 'skipped') continue;
      // A mine, a decoy or a real hit all stop the run.
      if (result !== 'miss' || ctx.turnEnded) {
        stoppedAt = cell;
        break;
      }
    }

    ctx.effects.push({
      kind: 'torpedoRun',
      by: ctx.slot,
      path: travelled,
      stoppedAt,
    });
  },
};

/**
 * The travel path, ordered from the entry edge inward and cut to range.
 *
 * Exported because the UI previews it: the player sees the exact water the
 * torpedo will cover before spending seven energy on it.
 */
export function torpedoPath(
  cell: CellIndex,
  orientation: 'h' | 'v',
  range: number = TORPEDO_RANGE,
): CellIndex[] {
  const line = fullLine(cell, orientation);
  const nearLowEdge =
    orientation === 'h' ? toX(cell) < BOARD_SIZE / 2 : toY(cell) < BOARD_SIZE / 2;
  const fromEntryEdge = nearLowEdge ? line : line.slice().reverse();
  return fromEntryEdge.slice(0, range);
}

/**
 * Battleship salvo: three independent impacts, free but on a long cooldown.
 * Costs no energy on purpose — it is the reward for keeping the flagship afloat.
 */
export const salvo: AbilityDefinition = {
  id: 'salvo',
  category: 'attack',
  icon: '🔱',
  baseCost: ABILITY_COSTS.salvo,
  targeting: 'multi',
  targetCount: SALVO_SHOTS,
  endsTurn: true,

  cost: () => 0,

  available(ctx) {
    const flagship = ctx.attacker.ships.find(
      (s) => s.shipClass === 'battleship' && !s.sunk,
    );
    if (!flagship) return { ok: false, reason: 'ability.noBattleship' };

    if (
      crosswindGrounded(
        ctx.state.weather.current,
        ctx.attacker.gadgets.includes('stormRider'),
      )
    ) {
      return { ok: false, reason: 'ability.groundedByCrosswind' };
    }

    if (
      flagship.lastSalvoRound !== null &&
      ctx.state.round - flagship.lastSalvoRound < SALVO_COOLDOWN_ROUNDS
    ) {
      return { ok: false, reason: 'ability.salvoOnCooldown' };
    }
    return { ok: true };
  },

  // Arming the cooldown is the attacker's own bookkeeping, so it must survive
  // the online path where the defender does the resolving.
  commit(ctx) {
    const flagship = ctx.attacker.ships.find(
      (s) => s.shipClass === 'battleship' && !s.sunk,
    );
    if (flagship) flagship.lastSalvoRound = ctx.state.round;
  },

  resolve(ctx, target) {
    for (const cell of (target.cells ?? []).slice(0, SALVO_SHOTS)) {
      resolveImpact(ctx, cell, { skipResolved: true });
      if (ctx.turnEnded) break;
    }
  },
};
