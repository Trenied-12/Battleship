/**
 * Offline AI opponent.
 *
 * Structurally incapable of cheating: it receives a `PlayerView` — the same
 * fog-of-war projection a human client gets — and has no access to the full
 * state. If it ever appears to know where your ships are, that is a real bug in
 * `projection.ts`, not a difficulty setting (ARCHITECTURE §4).
 *
 * Strategy is the classic hunt/target loop backed by a probability-density map:
 *
 *   HUNT   no damaged ship known → shoot where the remaining fleet could most
 *          plausibly sit, counting every legal placement of every surviving ship
 *   TARGET a damaged ship is known → extend along the hit cluster, since a ship
 *          is a straight line and two hits fix its axis
 */

import {
  ALL_CELLS,
  BOARD_SIZE,
  FLEET_TEMPLATE,
  SHIP_SIZES,
  isValidXY,
  orthogonalNeighbours,
  shipCells,
  surroundingCells,
  toCell,
  toX,
  toY,
} from '../engine';
import { ABILITIES, checkAbility } from '../content/abilities';
import { nextFloat, pick, shuffle } from '../engine/rng';
import type {
  AbilityContext,
  CellIndex,
  CellMark,
  GameAction,
  GameState,
  PlayerSlot,
  PlayerView,
  RngState,
  ShipClass,
} from '../engine';

export type Difficulty = 'recruit' | 'officer' | 'admiral';

export interface AiConfig {
  difficulty: Difficulty;
  /** 0..1 — how often the AI deliberately plays a worse move. */
  noise: number;
}

export const AI_PRESETS: Record<Difficulty, AiConfig> = {
  // Shoots almost at random and never spends energy — a gentle first opponent.
  recruit: { difficulty: 'recruit', noise: 0.55 },
  // Solid hunt/target, occasional radar.
  officer: { difficulty: 'officer', noise: 0.18 },
  // Full density map, board inference, aggressive ability use.
  admiral: { difficulty: 'admiral', noise: 0.0 },
};

// ─────────────────────────────────────────────────────────────────────────────
// Board knowledge
// ─────────────────────────────────────────────────────────────────────────────

interface Knowledge {
  marks: Record<CellIndex, CellMark>;
  /** Cells proven to be water — misses, mines, and (on admiral) sunk halos. */
  water: Set<CellIndex>;
  /** Hits on ships that have not sunk yet — the target-mode cluster. */
  liveHits: CellIndex[];
  /** Sizes of enemy ships still afloat. */
  remainingSizes: number[];
}

function buildKnowledge(view: PlayerView, infer: boolean): Knowledge {
  const marks = view.me.intel.marks;
  const water = new Set<CellIndex>();
  const liveHits: CellIndex[] = [];

  for (const cell of ALL_CELLS) {
    const mark = marks[cell];
    if (mark === 'miss' || mark === 'mine') water.add(cell);
    if (mark === 'sunk') water.add(cell); // occupied, but not by a LIVE ship
    if (mark === 'hit') liveHits.push(cell);
  }

  // Ships may not touch: everything around a wreck is guaranteed open water.
  if (infer) {
    for (const ship of view.opponent.sunkShips) {
      for (const cell of ship.cells) {
        for (const around of surroundingCells(cell)) water.add(around);
      }
    }
  }

  // Which hulls are still out there?
  const sunkByClass = new Map<ShipClass, number>();
  for (const ship of view.opponent.sunkShips) {
    sunkByClass.set(ship.shipClass, (sunkByClass.get(ship.shipClass) ?? 0) + 1);
  }
  const remainingSizes: number[] = [];
  for (const entry of FLEET_TEMPLATE) {
    const alive = entry.count - (sunkByClass.get(entry.shipClass) ?? 0);
    for (let i = 0; i < alive; i++) remainingSizes.push(entry.size);
  }

  return { marks, water, liveHits, remainingSizes };
}

const isUnknown = (k: Knowledge, cell: CellIndex): boolean =>
  k.marks[cell] === undefined;

// ─────────────────────────────────────────────────────────────────────────────
// Probability density
// ─────────────────────────────────────────────────────────────────────────────

/**
 * For every unexplored cell, counts how many legal placements of the surviving
 * fleet would cover it. Placements that also explain a known live hit are
 * weighted far higher — that is what turns hunting into targeting without a
 * separate code path.
 */
export function densityMap(k: Knowledge): number[] {
  const density = new Array<number>(BOARD_SIZE * BOARD_SIZE).fill(0);
  const liveHitSet = new Set(k.liveHits);

  for (const size of k.remainingSizes) {
    for (const orientation of ['h', 'v'] as const) {
      for (const origin of ALL_CELLS) {
        const cells = shipCells(origin, size, orientation);
        if (cells.length === 0) continue;

        // A placement is impossible if it covers proven water or a wreck.
        if (cells.some((c) => k.water.has(c))) continue;

        const covered = cells.filter((c) => liveHitSet.has(c)).length;
        // Every hit this placement explains makes it dramatically more likely.
        const weight = covered > 0 ? 1 + covered * 40 : 1;

        for (const cell of cells) {
          if (isUnknown(k, cell)) density[cell] += weight;
        }
      }
    }
  }

  return density;
}

/**
 * Target mode: once two hits line up, the ship's axis is known, so only the two
 * ends of that line are worth shooting. Returns an empty list while hunting.
 */
function targetCandidates(k: Knowledge): CellIndex[] {
  if (k.liveHits.length === 0) return [];

  const hitSet = new Set(k.liveHits);
  const open: CellIndex[] = [];

  // Look for a colinear pair to lock the axis down.
  for (const hit of k.liveHits) {
    for (const orientation of ['h', 'v'] as const) {
      const step = orientation === 'h' ? 1 : BOARD_SIZE;
      const neighbour = orientation === 'h' ? toCell(toX(hit) + 1, toY(hit)) : hit + step;
      if (!hitSet.has(neighbour)) continue;

      // Walk both ends of the run.
      for (const direction of [-1, 1]) {
        let cursor = hit;
        while (hitSet.has(cursor)) {
          const nx = orientation === 'h' ? toX(cursor) + direction : toX(cursor);
          const ny = orientation === 'v' ? toY(cursor) + direction : toY(cursor);
          if (!isValidXY(nx, ny)) break;
          cursor = toCell(nx, ny);
        }
        if (isUnknown(k, cursor) && !k.water.has(cursor)) open.push(cursor);
      }
    }
  }

  if (open.length > 0) return [...new Set(open)];

  // Single hit, axis unknown — probe its orthogonal neighbours.
  for (const hit of k.liveHits) {
    for (const neighbour of orthogonalNeighbours(hit)) {
      if (isUnknown(k, neighbour) && !k.water.has(neighbour)) open.push(neighbour);
    }
  }
  return [...new Set(open)];
}

// ─────────────────────────────────────────────────────────────────────────────
// Decision making
// ─────────────────────────────────────────────────────────────────────────────

/** The best cell to shoot, given everything the AI legitimately knows. */
function chooseCell(k: Knowledge, config: AiConfig, rng: RngState): CellIndex {
  const unknown = ALL_CELLS.filter((c) => isUnknown(k, c));
  if (unknown.length === 0) return 0; // board exhausted; caller handles game over

  // Deliberate mistakes keep the lower difficulties beatable and human-feeling.
  if (config.noise > 0 && nextFloat(rng) < config.noise) {
    return pick(rng, unknown);
  }

  const targets = targetCandidates(k);
  if (targets.length > 0) {
    // Rank the ends of a known cluster by density too — the longer side wins.
    const density = densityMap(k);
    return targets.reduce((best, cell) =>
      density[cell] > density[best] ? cell : best,
    );
  }

  const density = densityMap(k);

  // On a fully open board the parity trick halves the search: the smallest
  // surviving ship is 1 cell here, so it only applies while subs are all sunk.
  const smallest = Math.min(...k.remainingSizes);
  const candidates = shuffle(rng, unknown).filter((cell) =>
    smallest > 1 ? (toX(cell) + toY(cell)) % smallest === 0 : true,
  );
  const pool = candidates.length > 0 ? candidates : unknown;

  let best = pool[0];
  for (const cell of pool) if (density[cell] > density[best]) best = cell;
  return best;
}

/**
 * Considers spending energy. Intel abilities are free of tempo cost, so the AI
 * takes them whenever they would actually narrow the board down.
 */
function chooseAbility(
  view: PlayerView,
  k: Knowledge,
  config: AiConfig,
  state: GameState,
  slot: PlayerSlot,
  rng: RngState,
): GameAction | null {
  if (config.difficulty === 'recruit') return null;

  const ctx: AbilityContext = {
    state,
    attacker: state.players[slot],
    defender: state.players[slot === 0 ? 1 : 0],
    slot,
    rng,
    effects: [],
    turnEnded: false,
    earnedExtraTurn: false,
  };

  const energy = view.me.energy;
  const density = densityMap(k);
  const hunting = k.liveHits.length === 0;

  // Salvo is free and on a cooldown — never worth holding back once it is up.
  if (checkAbility('salvo', ctx).ok) {
    const cells = ALL_CELLS.filter((c) => isUnknown(k, c))
      .sort((a, b) => density[b] - density[a])
      .slice(0, ABILITIES.salvo.targetCount ?? 3);
    if (cells.length === (ABILITIES.salvo.targetCount ?? 3)) {
      return { type: 'useAbility', player: slot, ability: 'salvo', target: { cells } };
    }
  }

  // Finish a wounded ship with artillery rather than guessing at its ends.
  if (!hunting && energy >= 6 && checkAbility('artillery', ctx).ok) {
    const anchor = k.liveHits[0];
    const orientation = nextFloat(rng) < 0.5 ? 'h' : 'v';
    return {
      type: 'useAbility',
      player: slot,
      ability: 'artillery',
      target: { cell: anchor, orientation },
    };
  }

  // While hunting, information beats ordnance. Radar the densest region.
  if (hunting && checkAbility('radar', ctx).ok && energy >= ABILITIES.radar.cost(ctx)) {
    // Only sweep somewhere still genuinely unknown.
    const best = ALL_CELLS.filter(
      (c) => toX(c) > 0 && toX(c) < 9 && toY(c) > 0 && toY(c) < 9,
    ).reduce((a, b) => (density[a] >= density[b] ? a : b));
    if (density[best] > 0) {
      return {
        type: 'useAbility',
        player: slot,
        ability: 'radar',
        target: { cell: best },
      };
    }
  }

  // Admirals dive a submarine when the enemy is closing in on one.
  if (config.difficulty === 'admiral' && checkAbility('dive', ctx).ok) {
    const threatened = view.me.ships.find(
      (s) => s.shipClass === 'submarine' && !s.sunk && !s.abilityUsed && s.hits.length > 0,
    );
    if (threatened) {
      return {
        type: 'useAbility',
        player: slot,
        ability: 'dive',
        target: { shipId: threatened.id },
      };
    }
  }

  return null;
}

/**
 * The AI's move for the current turn.
 *
 * `state` is needed only to build the ability context (costs depend on weather
 * and gadgets). All *board* reasoning goes through `view`, which is projected —
 * so the AI still cannot see the enemy fleet.
 */
export function chooseAction(
  view: PlayerView,
  state: GameState,
  slot: PlayerSlot,
  config: AiConfig,
  rng: RngState,
): GameAction {
  const knowledge = buildKnowledge(view, config.difficulty === 'admiral');

  const ability = chooseAbility(view, knowledge, config, state, slot, rng);
  if (ability) return ability;

  return { type: 'fire', player: slot, cell: chooseCell(knowledge, config, rng) };
}

/** Ship classes the AI names in its taunts — kept out of the engine on purpose. */
export const AI_NAMES: Record<Difficulty, string> = {
  recruit: 'Rekrut Rasmus',
  officer: 'Offizier Okka',
  admiral: 'Admiral Adler',
};

export { buildKnowledge };
export type { Knowledge };

// Re-exported so the placement screen can give the AI a fleet without pulling
// in the whole engine barrel.
export { SHIP_SIZES };
