/**
 * Firestore document shapes.
 *
 * Deliberately separate from the engine's runtime types (docs/DATA-MODEL.md):
 * Firestore dislikes deeply nested arrays, and the runtime model must stay free
 * to evolve without breaking documents already written. Mappers bridge the two.
 */

import type {
  CellIndex,
  Effect,
  EndReason,
  GadgetId,
  GameAction,
  GamePhase,
  PlacedShip,
  PlayerSlot,
  WeatherId,
} from '@/game/engine';

/** Firestore Timestamp, kept structural so this file needs no SDK import. */
export interface Timestamped {
  seconds: number;
  nanoseconds: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// users/{uid}
// ─────────────────────────────────────────────────────────────────────────────

export interface UserProfile {
  displayName: string;
  photoURL: string | null;
  createdAt: Timestamped;
  lastSeenAt: Timestamped;
  country: string | null;
}

export interface UserProgression {
  level: number;
  xp: number;
  coins: number;
  unlockedGadgets: GadgetId[];
  /** Exactly three when set; the cap is also enforced in the security rules. */
  loadout: GadgetId[];
}

export interface LifetimeStats {
  gamesPlayed: number;
  wins: number;
  losses: number;
  currentStreak: number;
  bestStreak: number;
  shotsFired: number;
  hits: number;
  shipsSunk: number;
  shipsLost: number;
  minesTriggered: number;
  decoysTriggered: number;
  perfectWins: number;
  totalDurationMs: number;
  totalTurns: number;
  fastestWinTurns: number | null;
  /** Ability id → times used. Drives the "favourite weapon" stat. */
  abilityUsage: Partial<Record<string, number>>;
  /** Cell index → times fired at. Drives the shot heat map. */
  shotHeatmap: Partial<Record<CellIndex, number>>;
  /** Ship class → kills and losses, for the per-ship breakdown. */
  byShipClass: Partial<Record<string, { sunk: number; lost: number }>>;
}

export interface UserRating {
  elo: number;
  seasonElo: number;
  seasonId: string | null;
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
}

export interface UserDoc {
  profile: UserProfile;
  progression: UserProgression;
  stats: LifetimeStats;
  rating: UserRating;
  achievements: Record<string, { progress: number; unlockedAt: Timestamped | null }>;
}

// ─────────────────────────────────────────────────────────────────────────────
// games/{gameId} — public to both participants, holds NO ship positions
// ─────────────────────────────────────────────────────────────────────────────

export type GameStatus = 'waiting' | 'placement' | 'active' | 'finished' | 'abandoned';

export interface GameDoc {
  status: GameStatus;
  /** Duplicated from `players` so `array-contains` queries work. */
  playerIds: string[];
  players: Record<
    string,
    { slot: PlayerSlot; displayName: string; ready: boolean; lastSeenAt: Timestamped }
  >;

  seed: number;
  rulesVersion: number;
  createdAt: Timestamped;
  updatedAt: Timestamped;

  phase: GamePhase;
  activePlayer: PlayerSlot;
  round: number;
  turn: number;
  weather: { current: WeatherId; until: number; nextRollRound: number };

  /** SHA-256 of each player's fleet + salt. See ARCHITECTURE §4. */
  commitments: Record<string, string>;
  /**
   * Written only at the end, so the commitments can be verified.
   *
   * Carries mines and decoys as well as ships, because all three went into the
   * hash — a reveal without them could not be checked at all.
   */
  reveal: Record<
    string,
    { fleet: PlacedShip[]; mines: CellIndex[]; decoys: CellIndex[]; salt: string }
  > | null;

  winner: PlayerSlot | null;
  endReason: EndReason | null;
  lastSeq: number;
}

/**
 * games/{gameId}/actions/{seq} — append-only, immutable.
 *
 * Two kinds of entry share the collection, because the resolution protocol
 * needs a second write that the first author is not allowed to make:
 *
 *   • **Move** — `action` is set. Written by whoever is on turn.
 *   • **Answer** — `resolves` is set. Written by the client that owns the
 *     targeted board, once it has resolved the move against its real fleet.
 *
 * A move against the enemy board is only applied once its answer has arrived;
 * a move that touches nothing hidden (placement, resignation, an ability aimed
 * at one's own ship) carries its resolution inline and applies immediately.
 */
export interface ActionDoc {
  seq: number;
  by: string;
  at: Timestamped;

  /** Set on a move entry. */
  action?: GameAction;
  /** Seq of the move this entry answers. Set on an answer entry. */
  resolves?: number;
  /** The authoritative effects, projected for the recipient. */
  resolution?: Effect[];
  /** The resolver's RNG position, so both sides keep drawing in step. */
  rngCursor?: number;
}

/**
 * lobbies/{code} — the join code IS the document id.
 *
 * Firestore has no unique constraint, but a document id is one by definition,
 * so claiming a code and proving it is free is the same operation. Same trick
 * as `usernames/{name}`.
 */
export interface LobbyDoc {
  gameId: string;
  hostId: string;
  hostName: string;
  guestId: string | null;
  status: 'open' | 'full' | 'closed';
  /** Open lobbies are listed publicly; private ones need the code. */
  listed: boolean;
  createdAt: Timestamped;
}

/** games/{gameId}/private/{uid} — readable ONLY by uid. The fog of war. */
export interface PrivateDoc {
  fleet: PlacedShip[];
  mines: CellIndex[];
  decoys: CellIndex[];
  /** Random salt; without it the commitment hash would be brute-forceable. */
  salt: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// replays/{gameId}
// ─────────────────────────────────────────────────────────────────────────────

export interface ReplayDoc {
  meta: {
    playerIds: string[];
    playerNames: string[];
    winner: PlayerSlot | null;
    endReason: EndReason | null;
    durationMs: number;
    turns: number;
    rounds: number;
    finishedAt: Timestamped;
    rulesVersion: number;
    seed: number;
  };
  /** The full action log — replaying it through the engine IS the replay. */
  actions: GameAction[];
  /** Both boards, now safe to publish. */
  reveal: Record<string, PlacedShip[]>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Collection paths — one place to change, no string literals scattered around
// ─────────────────────────────────────────────────────────────────────────────

export const paths = {
  user: (uid: string) => `users/${uid}`,
  username: (name: string) => `usernames/${name.toLowerCase()}`,
  game: (gameId: string) => `games/${gameId}`,
  actions: (gameId: string) => `games/${gameId}/actions`,
  /** Zero-padded so lexicographic order equals chronological order. */
  action: (gameId: string, seq: number) =>
    `games/${gameId}/actions/${String(seq).padStart(6, '0')}`,
  privateState: (gameId: string, uid: string) => `games/${gameId}/private/${uid}`,
  presence: (gameId: string, uid: string) => `games/${gameId}/presence/${uid}`,
  replay: (gameId: string) => `replays/${gameId}`,
  leaderboard: (board: string) => `leaderboards/${board}/entries`,
  season: (seasonId: string) => `seasons/${seasonId}`,
  seasonEntries: (seasonId: string) => `seasons/${seasonId}/entries`,
  friends: (uid: string) => `friendships/${uid}/friends`,
  lobbies: () => 'lobbies',
} as const;
