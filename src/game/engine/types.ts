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
  /**
   * Hits the cloaking shield will still swallow (Season 1).
   *
   * Separate from `armorAbsorbed` on purpose: that one is a passive property of
   * the gadget and only ever applies to an undamaged hull, while this is a
   * charge the player spent energy on and can put on a ship that is already
   * taking fire.
   */
  shieldCharges: number;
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
  | 'repair' // granted by the emergencyRepair gadget
  | 'cloakShield'; // Season 1: one ship swallows the next hit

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
  /**
   * Online only: the OPPONENT reported ready without revealing anything.
   *
   * Their fleet must never travel over the wire (ARCHITECTURE §4), so this
   * seats a phantom fleet instead — the right ships with the right ids and
   * sizes, but no positions. It fills in only where the enemy chooses to
   * reveal something, which in practice means a ship going down.
   */
  | {
      type: 'placeFleetHidden';
      player: PlayerSlot;
      gadgets: GadgetId[];
      /** SHA-256 of their fleet, checked against the reveal at the end. */
      commitment: string;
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
  /** A cloaking shield was raised. Owner-only — it names one of their ships. */
  | { kind: 'shield'; owner: PlayerSlot; shipId: string; charges: number }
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
  /**
   * The subset of `effects` the ability itself produced, before the reducer
   * added turn, energy and weather bookkeeping.
   *
   * This is what an online client publishes as its authoritative answer: the
   * opponent feeds it back in as `ApplyOptions.resolution` and lands on the
   * same state without ever seeing the board it was computed from.
   */
  resolution: Effect[];
  /**
   * The RNG cursor immediately after the ability resolved, before any turn or
   * weather bookkeeping.
   *
   * Resolving consumes random numbers (shot drift in high seas, the spotter's
   * scan) — but only on the client that actually resolves. Without carrying the
   * cursor across, the two sides would roll different weather three rounds
   * later and diverge for reasons no one could trace back to a shot.
   */
  rngCursor: number;
  /** i18n key describing why a rejected action was invalid. */
  error?: string;
}

/** Extra inputs for `applyAction`. Offline play needs none of them. */
export interface ApplyOptions {
  /**
   * The outcome, as computed by the client that owns the affected board.
   * When present the engine does not resolve the ability itself — it mirrors
   * this result instead, because the information needed to derive it is
   * deliberately not on this machine.
   */
  resolution?: Effect[];
  /**
   * The RNG cursor the resolving client reported alongside `resolution`.
   * Adopted verbatim, so both sides draw the same numbers from here on.
   */
  rngCursor?: number;
  /**
   * The action arrived over the network, already validated by the client that
   * issued it. Availability checks are skipped.
   *
   * Necessary, not lax: our copy of the remote fleet is a phantom, so per-ship
   * charges and cooldowns we cannot see would produce false rejections — and a
   * rejected action on one side only is exactly how two clients drift apart.
   * Rule violations remain visible in the immutable action log.
   */
  trusted?: boolean;
}
