/**
 * Core domain types for Battleship 2.0.
 *
 * This module is the vocabulary of the whole game. It must stay free of any
 * React, Firebase or browser dependency — see docs/ARCHITECTURE.md §1.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Geometry
// ─────────────────────────────────────────────────────────────────────────────

/** A board cell, encoded as a flat index `y * BOARD_SIZE + x` (0..99). ADR-007. */
export type CellIndex = number;

export type Orientation = 'h' | 'v';

/** Which side of the match a player sits on. */
export type PlayerSlot = 0 | 1;

/** A rectangular region, used by recon and area abilities. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Fleet
// ─────────────────────────────────────────────────────────────────────────────

export type ShipClass = 'battleship' | 'cruiser' | 'destroyer' | 'submarine';

/** A ship as authored during placement, before the match starts. */
export interface PlacedShip {
  id: string;
  shipClass: ShipClass;
  origin: CellIndex;
  orientation: Orientation;
}

/** A ship during a live match. */
export interface Ship extends PlacedShip {
  size: number;
  /** Denormalised for fast hit tests — the hottest path in the engine. */
  cells: CellIndex[];
  hits: CellIndex[];
  sunk: boolean;

  /** One-shot per-ship ability (submarine dive, smoke screen) already spent. */
  abilityUsed: boolean;
  /** Round number until which this ship cannot be hit (submarine dive). */
  submergedUntil: number | null;
  /** Last round the battleship fired its salvo, for the cooldown check. */
  lastSalvoRound: number | null;
  /** Hits absorbed by the `reinforcedHull` gadget. */
  armorAbsorbed: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Abilities, weather, gadgets
// ─────────────────────────────────────────────────────────────────────────────

export type AbilityId =
  | 'shot' // standard attack, free
  | 'radar' // 3×3 area, reports ship COUNT only
  | 'artillery' // 3 cells in a line
  | 'torpedo' // travels a row/column, hits the first ship
  | 'recon' // aircraft: large area, reports presence only
  | 'salvo' // battleship: 3 simultaneous impacts
  | 'dive' // submarine: untargetable for 2 rounds
  | 'smoke' // ship: blocks enemy radar for 3 rounds
  | 'repair'; // granted by the emergencyRepair gadget

export type WeatherId =
  | 'clear'
  | 'storm' // intel abilities cost double
  | 'denseFog' // all special abilities disabled
  | 'thunderstorm' // every mine on both boards detonates
  | 'highSeas' // shots may drift to a neighbouring cell
  | 'deadCalm' // both players gain bonus energy
  | 'solarFlare' // radar readings become inaccurate
  | 'crosswind'; // heavy ordnance (artillery, torpedo, salvo) grounded

export type GadgetId =
  | 'reinforcedHull'
  | 'extraMine'
  | 'extraDecoy'
  | 'efficientRadar'
  | 'rapidCharge'
  | 'sonarPulse'
  | 'evasiveManeuvers'
  | 'heavyOrdnance'
  | 'minesweeper'
  | 'spotter'
  | 'emergencyRepair'
  | 'stormRider';

/** Payload describing where an ability is aimed. */
export interface AbilityTarget {
  cell?: CellIndex;
  orientation?: Orientation;
  /** Multi-cell aim, used by the battleship salvo. */
  cells?: CellIndex[];
  /** Aims at one of your OWN ships — dive, smoke. */
  shipId?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Player state
// ─────────────────────────────────────────────────────────────────────────────

export type CellMark = 'miss' | 'hit' | 'sunk' | 'decoy' | 'mine';

export interface RadarReading {
  cells: CellIndex[];
  count: number;
  round: number;
  /** True when weather made this reading unreliable (solar flare). */
  unreliable: boolean;
}

export interface ReconReading {
  area: Area;
  present: boolean;
  round: number;
}

/** A smoke screen on the owner's own board; blocks the opponent's radar. */
export interface FogZone {
  cells: CellIndex[];
  until: number;
}

export interface MatchStats {
  shotsFired: number;
  hits: number;
  misses: number;
  shipsSunk: number;
  abilitiesUsed: Partial<Record<AbilityId, number>>;
  minesTriggered: number;
  decoysTriggered: number;
  energySpent: number;
  longestHitStreak: number;
  currentHitStreak: number;
}

export interface PlayerState {
  id: string;
  slot: PlayerSlot;
  displayName: string;
  isAI: boolean;

  // ── Secret: projected away for the opponent (see projection.ts) ──
  ships: Ship[];
  mines: CellIndex[];
  decoys: CellIndex[];
  triggeredDecoys: CellIndex[];

  // ── Public ──
  energy: number;
  gadgets: GadgetId[];
  fogZones: FogZone[];
  /** Gadgets with a once-per-match charge that has been spent. */
  gadgetsUsed: GadgetId[];
  ready: boolean;

  /** What this player has learned about the OPPONENT's board. */
  intel: {
    marks: Record<CellIndex, CellMark>;
    radar: RadarReading[];
    recon: ReconReading[];
  };

  stats: MatchStats;
}

// ─────────────────────────────────────────────────────────────────────────────
// Game state
// ─────────────────────────────────────────────────────────────────────────────

export type GamePhase = 'placement' | 'battle' | 'finished';

export type EndReason =
  | 'fleetDestroyed'
  | 'resign'
  | 'timeout'
  | 'invalidCommitment';

export interface WeatherState {
  current: WeatherId;
  /** Round at which the current weather expires. */
  until: number;
  /** Round at which the next weather roll happens. */
  nextRollRound: number;
}

/** Seeded PRNG state. Part of the game state so replays stay bit-identical. */
export interface RngState {
  seed: number;
  cursor: number;
}

export interface LogEntry {
  turn: number;
  round: number;
  player: PlayerSlot;
  /** i18n key plus interpolation values — never a pre-rendered sentence. */
  key: string;
  values?: Record<string, string | number>;
  tone: 'neutral' | 'good' | 'bad' | 'system';
}

export interface GameState {
  id: string;
  /** Balance version this match runs under. ADR-009. */
  rulesVersion: number;
  rng: RngState;

  phase: GamePhase;
  players: [PlayerState, PlayerState];
  activePlayer: PlayerSlot;

  /** Increments on every resolved action. */
  turn: number;
  /** Increments when the turn returns to slot 0 — a full cycle. */
  round: number;

  weather: WeatherState;

  winner: PlayerSlot | null;
  endReason: EndReason | null;

  log: LogEntry[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Actions — the source of truth. ADR-002.
// ─────────────────────────────────────────────────────────────────────────────

export type GameAction =
  | {
      type: 'placeFleet';
      player: PlayerSlot;
      ships: PlacedShip[];
      mines: CellIndex[];
      decoys: CellIndex[];
      gadgets: GadgetId[];
    }
  | { type: 'fire'; player: PlayerSlot; cell: CellIndex }
  | {
      type: 'useAbility';
      player: PlayerSlot;
      ability: AbilityId;
      target: AbilityTarget;
    }
  | { type: 'resign'; player: PlayerSlot };

// ─────────────────────────────────────────────────────────────────────────────
// Effects — the animation script, the stats source and the log. ARCHITECTURE §3.
// ─────────────────────────────────────────────────────────────────────────────

export type ShotResult = 'miss' | 'hit' | 'sunk' | 'decoy' | 'evaded';

export type Effect =
  /** A single impact resolved against the defender's board. */
  | {
      kind: 'shot';
      by: PlayerSlot;
      cell: CellIndex;
      result: ShotResult;
      shipId?: string;
      /** Set when high seas pushed the shot off its intended cell. */
      driftedFrom?: CellIndex;
    }
  | { kind: 'mine'; owner: PlayerSlot; cell: CellIndex }
  | { kind: 'shipSunk'; owner: PlayerSlot; shipId: string; cells: CellIndex[] }
  | { kind: 'radar'; by: PlayerSlot; cells: CellIndex[]; count: number; unreliable: boolean }
  | { kind: 'radarBlocked'; by: PlayerSlot; cells: CellIndex[] }
  | { kind: 'recon'; by: PlayerSlot; area: Area; present: boolean }
  | { kind: 'torpedoRun'; by: PlayerSlot; path: CellIndex[]; stoppedAt: CellIndex | null }
  | { kind: 'energy'; player: PlayerSlot; delta: number; reason: string }
  | { kind: 'weather'; weather: WeatherId; until: number }
  | { kind: 'smoke'; owner: PlayerSlot; cells: CellIndex[]; until: number }
  | { kind: 'dive'; owner: PlayerSlot; shipId: string; until: number }
  | { kind: 'surface'; owner: PlayerSlot; shipId: string }
  | { kind: 'armorAbsorb'; owner: PlayerSlot; shipId: string; cell: CellIndex }
  | { kind: 'repair'; owner: PlayerSlot; shipId: string; cell: CellIndex }
  | { kind: 'turnSkipped'; player: PlayerSlot; reason: string }
  | { kind: 'turnChanged'; player: PlayerSlot; round: number }
  | { kind: 'extraTurn'; player: PlayerSlot }
  | { kind: 'gameOver'; winner: PlayerSlot; reason: EndReason };

/** Result of feeding one action through the engine. */
export interface ActionResult {
  ok: boolean;
  state: GameState;
  effects: Effect[];
  /** i18n key describing why a rejected action was invalid. */
  error?: string;
}
