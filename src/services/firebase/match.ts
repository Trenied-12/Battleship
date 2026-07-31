/**
 * Firestore transport for an online match.
 *
 * This module knows how to move actions and resolutions between two clients.
 * It knows nothing about the rules — no import from the engine beyond types.
 * Everything it writes is either public by design or already unreadable to the
 * opponent by security rule; the fleet only ever goes to `private/{uid}`.
 *
 * The action log is append-only and immutable, which is what makes it usable as
 * three things at once: the network protocol, the reconnect mechanism, and the
 * replay (ADR-002).
 */

import { getFirebase } from './client';
import { paths } from './schema';
import type { ActionDoc, GameDoc, LobbyDoc, PrivateDoc, Timestamped } from './schema';
import type { CellIndex, Effect, GameAction, PlacedShip, PlayerSlot } from '@/game/engine';
import type { SessionUser } from './auth';

export type Unsubscribe = () => void;

/** Ambiguous characters are left out — this code gets read aloud. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 5;

function makeCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** A seed both clients share; it fixes the weather and every scatter roll. */
function makeSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] >>> 0;
}

export interface MatchHandle {
  gameId: string;
  code: string;
  slot: PlayerSlot;
}

// ─────────────────────────────────────────────────────────────────────────────
// Creating and joining
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Opens a match and claims a join code.
 *
 * The code is the lobby's document id, so claiming it and checking that it is
 * free are the same write. On a collision we simply draw again — with 32^5
 * codes and a handful of concurrent matches, a second attempt is already
 * unlikely enough not to warrant a loop bound higher than this.
 */
export async function createMatch(
  user: SessionUser,
  options: { listed: boolean } = { listed: true },
): Promise<MatchHandle> {
  const { db } = await getFirebase();
  const { doc, serverTimestamp, setDoc } = await import('firebase/firestore');

  const gameId = doc(db, 'games', makeCode() + Date.now().toString(36)).id;
  const now = serverTimestamp() as unknown as Timestamped;

  const game: GameDoc = {
    status: 'waiting',
    playerIds: [user.uid],
    players: {
      [user.uid]: { slot: 0, displayName: user.displayName, ready: false, lastSeenAt: now },
    },
    seed: makeSeed(),
    rulesVersion: 1,
    createdAt: now,
    updatedAt: now,
    phase: 'placement',
    activePlayer: 0,
    round: 1,
    turn: 0,
    weather: { current: 'clear', until: Number.MAX_SAFE_INTEGER, nextRollRound: 5 },
    commitments: {},
    reveal: null,
    winner: null,
    endReason: null,
    lastSeq: -1,
  };

  await setDoc(doc(db, paths.game(gameId)), game);

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeCode();
    const lobby: LobbyDoc = {
      gameId,
      hostId: user.uid,
      hostName: user.displayName,
      guestId: null,
      status: 'open',
      listed: options.listed,
      createdAt: now,
    };
    try {
      const { getDoc } = await import('firebase/firestore');
      const ref = doc(db, 'lobbies', code);
      if ((await getDoc(ref)).exists()) continue;
      await setDoc(ref, lobby);
      return { gameId, code, slot: 0 };
    } catch {
      // Lost the race for this code; draw another.
    }
  }

  throw new Error('lobby.codeUnavailable');
}

export type JoinResult =
  | { ok: true; handle: MatchHandle }
  | { ok: false; reason: 'notFound' | 'full' | 'own' | 'denied' | 'failed' };

/** Joins by code and takes slot 1. */
export async function joinMatch(code: string, user: SessionUser): Promise<JoinResult> {
  const { db } = await getFirebase();
  const { doc, getDoc, serverTimestamp, updateDoc } = await import('firebase/firestore');

  const normalised = code.trim().toUpperCase();
  const lobbyRef = doc(db, 'lobbies', normalised);
  const snapshot = await getDoc(lobbyRef);
  if (!snapshot.exists()) return { ok: false, reason: 'notFound' };

  const lobby = snapshot.data() as LobbyDoc;
  if (lobby.hostId === user.uid) return { ok: false, reason: 'own' };
  if (lobby.guestId && lobby.guestId !== user.uid) return { ok: false, reason: 'full' };

  const now = serverTimestamp() as unknown as Timestamped;

  try {
    // The guest writes itself into the game first. If that succeeds it really
    // is a participant; flipping the lobby afterwards is only bookkeeping.
    await updateDoc(doc(db, paths.game(lobby.gameId)), {
      playerIds: [lobby.hostId, user.uid],
      [`players.${user.uid}`]: {
        slot: 1,
        displayName: user.displayName,
        ready: false,
        lastSeenAt: now,
      },
      status: 'placement',
      updatedAt: now,
    });
    await updateDoc(lobbyRef, { guestId: user.uid, status: 'full' });
    return { ok: true, handle: { gameId: lobby.gameId, code: normalised, slot: 1 } };
  } catch (error) {
    /*
     * Swallowing this used to turn a specific, fixable problem — the security
     * rules rejecting the write — into a blank "join failed" with nothing in
     * the console to go on. A rules mismatch is the single most likely reason
     * a join breaks, so it gets its own message and the code is logged.
     */
    const code = (error as { code?: string }).code ?? '';
    console.error('[battleship] join failed', code, error);
    return { ok: false, reason: code === 'permission-denied' ? 'denied' : 'failed' };
  }
}

/** Open matches waiting for an opponent, newest first. */
export async function watchOpenLobbies(
  onChange: (lobbies: (LobbyDoc & { code: string })[]) => void,
): Promise<Unsubscribe> {
  const { db } = await getFirebase();
  const { collection, limit, onSnapshot, orderBy, query, where } = await import(
    'firebase/firestore'
  );

  const q = query(
    collection(db, paths.lobbies()),
    where('status', '==', 'open'),
    orderBy('createdAt', 'desc'),
    limit(20),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      onChange(
        snapshot.docs
          .map((d) => ({ ...(d.data() as LobbyDoc), code: d.id }))
          .filter((lobby) => lobby.listed),
      );
    },
    // A missing index or a tightened rule must not take the screen down with
    // it — the join-by-code path keeps working either way.
    () => onChange([]),
  );
}

/** Withdraws a lobby the host no longer wants listed. */
export async function closeLobby(code: string): Promise<void> {
  const { db } = await getFirebase();
  const { deleteDoc, doc } = await import('firebase/firestore');
  await deleteDoc(doc(db, 'lobbies', code)).catch(() => {});
}

// ─────────────────────────────────────────────────────────────────────────────
// The match itself
// ─────────────────────────────────────────────────────────────────────────────

export async function watchGame(
  gameId: string,
  onChange: (game: GameDoc | null) => void,
): Promise<Unsubscribe> {
  const { db } = await getFirebase();
  const { doc, onSnapshot } = await import('firebase/firestore');
  return onSnapshot(doc(db, paths.game(gameId)), (snapshot) => {
    onChange(snapshot.exists() ? (snapshot.data() as GameDoc) : null);
  });
}

/**
 * Streams the action log in order.
 *
 * Ordered by document id, which is the zero-padded sequence number, so
 * lexicographic order is chronological order (see `paths.action`). Sorting by
 * the timestamp instead would be wrong: `serverTimestamp()` resolves after the
 * local write, so a client briefly sees its own entry with a null time.
 */
export async function watchActions(
  gameId: string,
  onChange: (entries: ActionDoc[]) => void,
): Promise<Unsubscribe> {
  const { collection, onSnapshot, orderBy, query } = await import('firebase/firestore');
  const { db } = await getFirebase();

  const q = query(collection(db, paths.actions(gameId)), orderBy('seq', 'asc'));
  return onSnapshot(q, (snapshot) => {
    onChange(snapshot.docs.map((d) => d.data() as ActionDoc));
  });
}

/** Appends a move. Fails loudly if the sequence number is already taken. */
export async function publishAction(
  gameId: string,
  seq: number,
  by: string,
  action: GameAction,
  inline?: { resolution: Effect[]; rngCursor: number },
): Promise<void> {
  const { db } = await getFirebase();
  const { doc, serverTimestamp, setDoc } = await import('firebase/firestore');

  const entry: ActionDoc = {
    seq,
    by,
    at: serverTimestamp() as unknown as Timestamped,
    action,
    ...(inline ? { resolution: inline.resolution, rngCursor: inline.rngCursor } : {}),
  };

  await setDoc(doc(db, paths.action(gameId, seq)), entry);
}

/** Appends the authoritative answer to somebody else's move. */
export async function publishResolution(
  gameId: string,
  seq: number,
  by: string,
  resolves: number,
  resolution: Effect[],
  rngCursor: number,
): Promise<void> {
  const { db } = await getFirebase();
  const { doc, serverTimestamp, setDoc } = await import('firebase/firestore');

  const entry: ActionDoc = {
    seq,
    by,
    at: serverTimestamp() as unknown as Timestamped,
    resolves,
    resolution,
    rngCursor,
  };

  await setDoc(doc(db, paths.action(gameId, seq)), entry);
}

// ─────────────────────────────────────────────────────────────────────────────
// The secret half
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Stores the fleet where only its owner can read it, and publishes the hash.
 *
 * Two writes on purpose. The fleet goes to `private/{uid}`, which the rules
 * make unreadable to everyone else; the commitment goes to the public game
 * document, where the opponent can check it once the match is over. Neither
 * write reveals anything the other side is not entitled to.
 */
export async function submitFleet(
  gameId: string,
  uid: string,
  fleet: PlacedShip[],
  mines: CellIndex[],
  decoys: CellIndex[],
  salt: string,
  commitment: string,
): Promise<void> {
  const { db } = await getFirebase();
  const { doc, serverTimestamp, setDoc, updateDoc } = await import('firebase/firestore');

  const secret: PrivateDoc = { fleet, mines, decoys, salt };
  await setDoc(doc(db, paths.privateState(gameId, uid)), secret);

  await updateDoc(doc(db, paths.game(gameId)), {
    [`commitments.${uid}`]: commitment,
    [`players.${uid}.ready`]: true,
    updatedAt: serverTimestamp(),
  });
}

/** Reads back one's own fleet after a reload. */
export async function loadOwnFleet(
  gameId: string,
  uid: string,
): Promise<PrivateDoc | null> {
  const { db } = await getFirebase();
  const { doc, getDoc } = await import('firebase/firestore');
  const snapshot = await getDoc(doc(db, paths.privateState(gameId, uid)));
  return snapshot.exists() ? (snapshot.data() as PrivateDoc) : null;
}

/**
 * Publishes fleet and salt once the match is decided, so the commitment can be
 * verified. Until this write, lying about a shot is undetectable; after it, it
 * is arithmetic.
 */
export async function revealFleet(
  gameId: string,
  uid: string,
  fleet: PlacedShip[],
  mines: CellIndex[],
  decoys: CellIndex[],
  salt: string,
): Promise<void> {
  const { db } = await getFirebase();
  const { doc, updateDoc } = await import('firebase/firestore');
  // Touches `reveal` and nothing else — deliberately not even `updatedAt`.
  // A finished match is immutable except for this one field, so any extra key
  // in the same write would be rejected by the security rules wholesale.
  await updateDoc(doc(db, paths.game(gameId)), {
    [`reveal.${uid}`]: { fleet, mines, decoys, salt },
  });
}

/** Records the outcome on the public document. */
export async function finishGame(
  gameId: string,
  winner: PlayerSlot | null,
  endReason: GameDoc['endReason'],
): Promise<void> {
  const { db } = await getFirebase();
  const { doc, serverTimestamp, updateDoc } = await import('firebase/firestore');
  await updateDoc(doc(db, paths.game(gameId)), {
    status: 'finished',
    winner,
    endReason,
    updatedAt: serverTimestamp(),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Presence
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Heartbeat, so the other side can tell "thinking" from "gone".
 *
 * A plain timestamp the opponent compares against, rather than Firebase
 * Realtime Database's `onDisconnect`: that would mean a second backend for one
 * boolean. A stale heartbeat is a slightly slower signal and costs nothing.
 */
export async function beat(gameId: string, uid: string): Promise<void> {
  const { db } = await getFirebase();
  const { doc, serverTimestamp, setDoc } = await import('firebase/firestore');
  await setDoc(doc(db, paths.presence(gameId, uid)), {
    at: serverTimestamp(),
  }).catch(() => {});
}

export async function watchPresence(
  gameId: string,
  uid: string,
  onChange: (lastSeenMs: number | null) => void,
): Promise<Unsubscribe> {
  const { db } = await getFirebase();
  const { doc, onSnapshot } = await import('firebase/firestore');
  return onSnapshot(doc(db, paths.presence(gameId, uid)), (snapshot) => {
    const data = snapshot.data() as { at?: { toMillis?: () => number } } | undefined;
    onChange(data?.at?.toMillis?.() ?? null);
  });
}
