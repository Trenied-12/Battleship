/**
 * Game state construction and cloning.
 *
 * `cloneState` is hand-written rather than delegated to Immer or structuredClone
 * on purpose: the engine must keep zero dependencies (ARCHITECTURE §6), and an
 * explicit clone that knows the shape is both faster and easier to audit than a
 * generic deep copy — the AI clones the state thousands of times per turn.
 */

import {
  ENERGY_START,
  RULES_VERSION,
  SECOND_PLAYER_ENERGY_BONUS,
  WEATHER_INTERVAL_ROUNDS,
} from './constants';
import { createRng } from './rng';
import type {
  GadgetId,
  GameState,
  MatchStats,
  PlayerSlot,
  PlayerState,
  Ship,
} from './types';

export interface PlayerConfig {
  id: string;
  displayName: string;
  isAI?: boolean;
  gadgets?: GadgetId[];
}

export interface GameConfig {
  id: string;
  seed: number;
  players: [PlayerConfig, PlayerConfig];
}

export function emptyStats(): MatchStats {
  return {
    shotsFired: 0,
    hits: 0,
    misses: 0,
    shipsSunk: 0,
    abilitiesUsed: {},
    minesTriggered: 0,
    decoysTriggered: 0,
    energySpent: 0,
    longestHitStreak: 0,
    currentHitStreak: 0,
  };
}

function createPlayer(config: PlayerConfig, slot: PlayerSlot): PlayerState {
  return {
    id: config.id,
    slot,
    displayName: config.displayName,
    isAI: config.isAI ?? false,
    ships: [],
    mines: [],
    decoys: [],
    triggeredDecoys: [],
    // Slot 1 shoots second and starts one unit up to make that even.
    energy: ENERGY_START + (slot === 1 ? SECOND_PLAYER_ENERGY_BONUS : 0),
    gadgets: config.gadgets ?? [],
    fogZones: [],
    gadgetsUsed: [],
    ready: false,
    intel: { marks: {}, radar: [], recon: [] },
    stats: emptyStats(),
  };
}

/** A fresh match in the placement phase. */
export function createGame(config: GameConfig): GameState {
  return {
    id: config.id,
    rulesVersion: RULES_VERSION,
    rng: createRng(config.seed),
    phase: 'placement',
    players: [
      createPlayer(config.players[0], 0),
      createPlayer(config.players[1], 1),
    ],
    activePlayer: 0,
    turn: 0,
    round: 1,
    weather: {
      current: 'clear',
      until: Infinity,
      nextRollRound: WEATHER_INTERVAL_ROUNDS,
    },
    winner: null,
    endReason: null,
    log: [],
  };
}

function cloneShip(ship: Ship): Ship {
  return {
    ...ship,
    cells: ship.cells.slice(),
    hits: ship.hits.slice(),
  };
}

function clonePlayer(player: PlayerState): PlayerState {
  return {
    ...player,
    ships: player.ships.map(cloneShip),
    mines: player.mines.slice(),
    decoys: player.decoys.slice(),
    triggeredDecoys: player.triggeredDecoys.slice(),
    gadgets: player.gadgets.slice(),
    gadgetsUsed: player.gadgetsUsed.slice(),
    fogZones: player.fogZones.map((z) => ({ ...z, cells: z.cells.slice() })),
    intel: {
      marks: { ...player.intel.marks },
      radar: player.intel.radar.map((r) => ({ ...r, cells: r.cells.slice() })),
      recon: player.intel.recon.map((r) => ({ ...r, area: { ...r.area } })),
    },
    stats: { ...player.stats, abilitiesUsed: { ...player.stats.abilitiesUsed } },
  };
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    rng: { ...state.rng },
    players: [clonePlayer(state.players[0]), clonePlayer(state.players[1])],
    weather: { ...state.weather },
    log: state.log.slice(),
  };
}

export const otherSlot = (slot: PlayerSlot): PlayerSlot => (slot === 0 ? 1 : 0);
