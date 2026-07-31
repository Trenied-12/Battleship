/**
 * Impact resolution — the single place where "something hits a cell" is decided.
 *
 * Every attacking ability (shot, artillery, torpedo, salvo) funnels through
 * `resolveImpact`. That is deliberate: mines, decoys, submerged submarines,
 * armour and hit-streak bookkeeping are subtle enough that a second
 * implementation would drift out of sync within a release or two.
 */

import { orthogonalNeighbours } from './board';
import { chance, pick } from './rng';
import { HIGH_SEAS_DRIFT_CHANCE } from './constants';
import type {
  CellIndex,
  Effect,
  GameState,
  PlayerSlot,
  PlayerState,
  RngState,
  Ship,
  ShotResult,
} from './types';

/** Everything an ability needs to do its work, assembled once per action. */
export interface AbilityContext {
  /** The mutable draft state for this action. */
  state: GameState;
  attacker: PlayerState;
  defender: PlayerState;
  slot: PlayerSlot;
  rng: RngState;
  effects: Effect[];
  /** Set when a mine ends the attacker's turn early. */
  turnEnded: boolean;
  /** Set when a free standard shot connected and earns another go. */
  earnedExtraTurn: boolean;
}

export interface ImpactOptions {
  /** Standard shots may drift in high seas; ordnance is guided and does not. */
  allowDrift?: boolean;
  /** Only the free standard shot can earn an extra turn. */
  canEarnExtraTurn?: boolean;
  /** Area weapons silently skip already-resolved cells instead of erroring. */
  skipResolved?: boolean;
}

/** Has this cell already been shot at by the attacker? */
export function isResolved(attacker: PlayerState, cell: CellIndex): boolean {
  const mark = attacker.intel.marks[cell];
  return mark === 'miss' || mark === 'hit' || mark === 'sunk' || mark === 'mine';
}

function isSubmerged(
  state: GameState,
  ship: { submergedUntil: number | null },
): boolean {
  return ship.submergedUntil !== null && state.round < ship.submergedUntil;
}

/**
 * Resolves one impact against the defender's board.
 * Mutates the draft, appends effects, returns what happened.
 */
export function resolveImpact(
  ctx: AbilityContext,
  targetCell: CellIndex,
  options: ImpactOptions = {},
): ShotResult | 'skipped' {
  const { state, attacker, defender } = ctx;
  let cell = targetCell;
  let driftedFrom: CellIndex | undefined;

  if (options.skipResolved && isResolved(attacker, cell)) return 'skipped';

  // ── High seas: the swell pushes the shot off target ──────────────────────
  if (
    options.allowDrift &&
    state.weather.current === 'highSeas' &&
    !attacker.gadgets.includes('stormRider') &&
    chance(ctx.rng, HIGH_SEAS_DRIFT_CHANCE)
  ) {
    const candidates = orthogonalNeighbours(cell).filter(
      (c) => !isResolved(attacker, c),
    );
    if (candidates.length > 0) {
      driftedFrom = cell;
      cell = pick(ctx.rng, candidates);
    }
  }

  // ── Mine: the defender's trap, triggered by the attacker ─────────────────
  const mineIndex = defender.mines.indexOf(cell);
  if (mineIndex !== -1) {
    defender.mines.splice(mineIndex, 1);
    attacker.intel.marks[cell] = 'mine';
    ctx.effects.push({ kind: 'mine', owner: defender.slot, cell });
    defender.stats.minesTriggered += 1;

    // The minesweeper gadget soaks the first mine of the match.
    const swept =
      attacker.gadgets.includes('minesweeper') &&
      !attacker.gadgetsUsed.includes('minesweeper');
    if (swept) {
      attacker.gadgetsUsed.push('minesweeper');
    } else {
      ctx.turnEnded = true;
      ctx.earnedExtraTurn = false;
      ctx.effects.push({
        kind: 'turnSkipped',
        player: attacker.slot,
        reason: 'mine',
      });
    }
    return 'miss';
  }

  // ── Decoy: reports a hit, damages nothing ────────────────────────────────
  if (defender.decoys.includes(cell) && !defender.triggeredDecoys.includes(cell)) {
    defender.triggeredDecoys.push(cell);
    // Marked as a plain hit on purpose — the attacker must not learn the truth.
    attacker.intel.marks[cell] = 'hit';
    attacker.stats.shotsFired += 1;
    attacker.stats.decoysTriggered += 1;
    ctx.effects.push({
      kind: 'shot',
      by: attacker.slot,
      cell,
      result: 'decoy',
      driftedFrom,
    });
    if (options.canEarnExtraTurn) ctx.earnedExtraTurn = true;
    return 'decoy';
  }

  const ship = defender.ships.find((s) => s.cells.includes(cell));
  attacker.stats.shotsFired += 1;

  // ── Submerged submarine: the shot passes through ─────────────────────────
  if (ship && !ship.sunk && isSubmerged(state, ship)) {
    attacker.intel.marks[cell] = 'miss';
    attacker.stats.misses += 1;
    attacker.stats.currentHitStreak = 0;
    ctx.effects.push({
      kind: 'shot',
      by: attacker.slot,
      cell,
      result: 'evaded',
      driftedFrom,
    });
    return 'evaded';
  }

  // ── Miss ─────────────────────────────────────────────────────────────────
  if (!ship || ship.sunk) {
    attacker.intel.marks[cell] = 'miss';
    attacker.stats.misses += 1;
    attacker.stats.currentHitStreak = 0;
    ctx.effects.push({
      kind: 'shot',
      by: attacker.slot,
      cell,
      result: 'miss',
      driftedFrom,
    });
    return 'miss';
  }

  // ── Cloaking shield: the charge the defender paid for eats this hit ──────
  //
  // Reported to the attacker as a plain miss, and the absorb effect is stripped
  // for them by projectEffects. Telling them "your shot was blocked" would hand
  // over the one thing the shield is bought to hide: that a ship is here.
  if (ship.shieldCharges > 0) {
    ship.shieldCharges -= 1;
    return absorbImpact(ctx, ship, cell, driftedFrom);
  }

  // ── Reinforced hull: the first hit on this ship is shrugged off ──────────
  if (
    defender.gadgets.includes('reinforcedHull') &&
    ship.armorAbsorbed === 0 &&
    ship.hits.length === 0
  ) {
    return absorbImpact(ctx, ship, cell, driftedFrom);
  }

  // ── Hit ──────────────────────────────────────────────────────────────────
  if (!ship.hits.includes(cell)) ship.hits.push(cell);
  attacker.stats.hits += 1;
  attacker.stats.currentHitStreak += 1;
  attacker.stats.longestHitStreak = Math.max(
    attacker.stats.longestHitStreak,
    attacker.stats.currentHitStreak,
  );

  /*
   * Absorbed shots count towards sinking.
   *
   * They must. An absorbed hit marks the cell as a miss on the attacker's
   * board, and a cell marked miss can never be fired at again — the standard
   * shot refuses it, artillery skips it, the torpedo runs straight through.
   * With `hits.length >= size` as the condition, a single absorb therefore made
   * the ship permanently unsinkable: one of its cells could no longer be
   * reached, so the count could never be completed. A fleet with reinforced
   * hulls could not be beaten at all.
   *
   * Counting the absorb keeps the protection meaningful — the attacker still
   * loses the hit confirmation, the follow-up shot and the streak — while the
   * hull goes down after the same number of shots as any other.
   */
  const sunk = isFinished(ship);
  if (sunk) {
    ctx.effects.push({
      kind: 'shot',
      by: attacker.slot,
      cell,
      result: 'sunk',
      shipId: ship.id,
      driftedFrom,
    });
    sinkShip(ctx, ship);
  } else {
    attacker.intel.marks[cell] = 'hit';
    ctx.effects.push({
      kind: 'shot',
      by: attacker.slot,
      cell,
      result: 'hit',
      shipId: ship.id,
      driftedFrom,
    });
  }

  // Spotter gadget: a connecting hit lets the crew read one neighbouring cell.
  if (!sunk && attacker.gadgets.includes('spotter')) {
    applySpotter(ctx, cell);
  }

  if (options.canEarnExtraTurn) ctx.earnedExtraTurn = true;
  return sunk ? 'sunk' : 'hit';
}

/**
 * Every cell of this hull has now been shot at, whether it connected or was
 * swallowed by armour.
 *
 * Absorbed shots have to count. An absorbed hit marks the cell as a miss on
 * the attacker's board, and a cell marked miss can never be fired at again —
 * the standard shot refuses it, artillery skips it, the torpedo runs straight
 * through. Counting only real hits therefore made a protected ship
 * *permanently unsinkable*: one of its cells was unreachable forever, so the
 * tally could never be completed and a fleet with reinforced hulls could not
 * be beaten at all.
 *
 * The protection stays worth its price: the attacker loses the hit
 * confirmation, the follow-up shot and the streak. They just do not lose the
 * ability to finish the job.
 */
function isFinished(ship: { hits: CellIndex[]; armorAbsorbed: number; size: number }): boolean {
  return ship.hits.length + ship.armorAbsorbed >= ship.size;
}

/** Puts a hull on the sea floor and tells everyone about it. */
function sinkShip(ctx: AbilityContext, ship: Ship): void {
  ship.sunk = true;
  // A sunk ship surfaces, so a dive can no longer shield the wreck.
  ship.submergedUntil = null;
  ship.shieldCharges = 0;
  ctx.attacker.stats.shipsSunk += 1;
  for (const c of ship.cells) ctx.attacker.intel.marks[c] = 'sunk';
  ctx.effects.push({
    kind: 'shipSunk',
    owner: ctx.defender.slot,
    shipId: ship.id,
    cells: ship.cells,
  });
}

/**
 * A protection swallowed this hit.
 *
 * Reported to the attacker as a plain miss — telling them the shot was blocked
 * would hand over exactly what the armour is there to hide. The sink check
 * still runs, because this cell has now been spent and cannot be revisited.
 */
function absorbImpact(
  ctx: AbilityContext,
  ship: Ship,
  cell: CellIndex,
  driftedFrom: CellIndex | undefined,
): ShotResult {
  const { attacker, defender } = ctx;

  ship.armorAbsorbed += 1;
  attacker.intel.marks[cell] = 'miss';
  attacker.stats.misses += 1;
  attacker.stats.currentHitStreak = 0;

  ctx.effects.push({ kind: 'armorAbsorb', owner: defender.slot, shipId: ship.id, cell });
  ctx.effects.push({
    kind: 'shot',
    by: attacker.slot,
    cell,
    result: 'miss',
    driftedFrom,
  });

  // The armour held, but there was nothing left to hold together.
  if (isFinished(ship)) sinkShip(ctx, ship);

  return 'miss';
}

/**
 * Reports whether ONE unexplored neighbour of a fresh hit holds a ship.
 *
 * Deliberately a single cell rather than the whole neighbourhood: with a
 * damaged ship on the board the surrounding cells are the exact information a
 * player is already hunting for, and revealing all four would collapse the
 * guessing game the moment the gadget is equipped.
 */
function applySpotter(ctx: AbilityContext, origin: CellIndex): void {
  const candidates = orthogonalNeighbours(origin).filter(
    (c) => !isResolved(ctx.attacker, c),
  );
  if (candidates.length === 0) return;

  const scanned = pick(ctx.rng, candidates);
  const occupied = ctx.defender.ships.some(
    (ship) => !ship.sunk && ship.cells.includes(scanned),
  );

  ctx.attacker.intel.radar.push({
    cells: [scanned],
    count: occupied ? 1 : 0,
    round: ctx.state.round,
    unreliable: false,
  });
  ctx.effects.push({
    kind: 'radar',
    by: ctx.attacker.slot,
    cells: [scanned],
    count: occupied ? 1 : 0,
    unreliable: false,
  });
}

/** True once every ship of this player is on the sea floor. */
export function fleetDestroyed(player: PlayerState): boolean {
  return player.ships.every((ship) => ship.sunk);
}
