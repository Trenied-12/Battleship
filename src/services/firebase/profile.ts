/**
 * Profile and leaderboard writes.
 *
 * ── Why this only ever posts ONE match at a time ─────────────────────────────
 * The security rules cap every update: at most 150 coins, one level, one more
 * win or loss, and ±64 ELO per write. That is the trust boundary from ADR-004
 * made concrete — without a server, bounding the damage is the only thing a
 * rule can do.
 *
 * The consequence is worth stating plainly: a pile of progress earned offline
 * can never be uploaded in bulk, because a rule cannot tell "I played fifty
 * matches on the train" from "I edited localStorage". Offline progress stays
 * local; online matches are what move the account.
 */

import { getFirebase } from './client';
import { paths } from './schema';
import type { UserDoc } from './schema';

export type Unsubscribe = () => void;

export interface MatchResult {
  won: boolean;
  coins: number;
  xp: number;
  /** Signed rating change, already clamped by the caller. */
  eloDelta: number;
  shotsFired: number;
  hits: number;
  shipsSunk: number;
  shipsLost: number;
  perfect: boolean;
  turns: number;
}

/**
 * Reads an account. Profiles are readable by any signed-in player, because a
 * leaderboard and a match history have to show names and ratings.
 */
export async function readProfile(uid: string): Promise<UserDoc | null> {
  const { db } = await getFirebase();
  const { doc, getDoc } = await import('firebase/firestore');
  const snapshot = await getDoc(doc(db, paths.user(uid)));
  return snapshot.exists() ? (snapshot.data() as UserDoc) : null;
}

/**
 * Books one finished match onto the account.
 *
 * A transaction, not a blind update: two devices signed into the same account
 * could finish two matches at once, and read-modify-write outside a transaction
 * would let the later one overwrite the earlier one's coins.
 */
export async function applyMatchResult(uid: string, result: MatchResult): Promise<void> {
  const { db } = await getFirebase();
  const { doc, runTransaction } = await import('firebase/firestore');
  const ref = doc(db, paths.user(uid));

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return;
    const data = snapshot.data() as UserDoc;

    const streak = result.won ? data.rating.streak + 1 : 0;

    transaction.update(ref, {
      'progression.coins': data.progression.coins + result.coins,
      'progression.xp': data.progression.xp + result.xp,
      'rating.elo': clampElo(data.rating.elo + result.eloDelta),
      'rating.wins': data.rating.wins + (result.won ? 1 : 0),
      'rating.losses': data.rating.losses + (result.won ? 0 : 1),
      'rating.streak': streak,
      'rating.bestStreak': Math.max(data.rating.bestStreak, streak),
      'stats.gamesPlayed': data.stats.gamesPlayed + 1,
      'stats.wins': data.stats.wins + (result.won ? 1 : 0),
      'stats.losses': data.stats.losses + (result.won ? 0 : 1),
      'stats.shotsFired': data.stats.shotsFired + result.shotsFired,
      'stats.hits': data.stats.hits + result.hits,
      'stats.shipsSunk': data.stats.shipsSunk + result.shipsSunk,
      'stats.shipsLost': data.stats.shipsLost + result.shipsLost,
      'stats.perfectWins': data.stats.perfectWins + (result.won && result.perfect ? 1 : 0),
      'stats.totalTurns': data.stats.totalTurns + result.turns,
      'stats.fastestWinTurns': result.won
        ? Math.min(data.stats.fastestWinTurns ?? Number.MAX_SAFE_INTEGER, result.turns)
        : data.stats.fastestWinTurns,
    });
  });
}

function clampElo(value: number): number {
  return Math.max(0, Math.min(4000, value));
}

// ─────────────────────────────────────────────────────────────────────────────
// Leaderboard
// ─────────────────────────────────────────────────────────────────────────────

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  elo: number;
  wins: number;
  losses: number;
}

/**
 * The denormalised projection the board reads from.
 *
 * A copy of numbers that also live on the user document — deliberately. A
 * leaderboard query has to sort and page across thousands of accounts, and
 * Firestore can only do that inside one collection. Marked as a trust boundary
 * in firestore.rules for the same reason as the profile: the client writes its
 * own row.
 */
export async function publishLeaderboardEntry(
  uid: string,
  entry: Omit<LeaderboardEntry, 'uid'>,
): Promise<void> {
  const { db } = await getFirebase();
  const { doc, setDoc } = await import('firebase/firestore');
  await setDoc(doc(db, `${paths.leaderboard('global')}/${uid}`), entry);
}

export async function watchLeaderboard(
  onChange: (entries: LeaderboardEntry[]) => void,
  max = 25,
): Promise<Unsubscribe> {
  const { db } = await getFirebase();
  const { collection, limit, onSnapshot, orderBy, query } = await import(
    'firebase/firestore'
  );

  const q = query(
    collection(db, paths.leaderboard('global')),
    orderBy('elo', 'desc'),
    orderBy('wins', 'desc'),
    limit(max),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      onChange(
        snapshot.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<LeaderboardEntry, 'uid'>) })),
      );
    },
    // A missing index must not blank the screen with no explanation.
    () => onChange([]),
  );
}
