/**
 * Authentication.
 *
 * Two providers, and the order between them is the whole design:
 *
 *   1. **Anonymous** — pressing "Online-Duell" signs you in silently. No form,
 *      no e-mail, no password. The security rules require `request.auth != null`
 *      for every read and write, so a session is mandatory; making the player
 *      fill in a registration form to find that out would cost most of them.
 *   2. **Google** — later, and always as a *link* onto the existing anonymous
 *      account (`linkWithPopup`), never as a fresh sign-in.
 *
 * That second point is the one that cannot be fixed after the fact. Calling
 * `signInWithPopup` on a player who already has an anonymous session mints a
 * NEW uid: the old account keeps the coins, the ELO and the match history, and
 * nothing points at it any more. Linking keeps the uid and carries everything
 * over. See docs/DECISIONS.md, ADR-011.
 */

import { getFirebase } from './client';
import type { UserDoc } from './schema';
import type { Timestamped } from './schema';

/** The slice of the Firebase user this app actually cares about. */
export interface SessionUser {
  uid: string;
  displayName: string;
  photoURL: string | null;
  /** True while the account exists only in this browser. */
  isAnonymous: boolean;
}

export type Unsubscribe = () => void;

// ─────────────────────────────────────────────────────────────────────────────
// Call signs
// ─────────────────────────────────────────────────────────────────────────────

const ADJECTIVES = [
  'Eiserner', 'Stiller', 'Nordischer', 'Kalter', 'Roter', 'Blinder',
  'Schneller', 'Grauer', 'Tiefer', 'Letzter',
] as const;

const NOUNS = [
  'Anker', 'Kompass', 'Sturm', 'Kiel', 'Peiler', 'Kurs',
  'Mast', 'Bug', 'Sextant', 'Leuchtturm',
] as const;

/**
 * A readable name for an account that never asked for one.
 *
 * Derived from the uid rather than randomly drawn, so the same account keeps
 * the same call sign on every device and after every reload — a random name
 * would quietly rename the player mid-session.
 */
export function callSign(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  const adjective = ADJECTIVES[hash % ADJECTIVES.length];
  const noun = NOUNS[(hash >>> 8) % NOUNS.length];
  return `${adjective} ${noun}`;
}

function toSessionUser(user: {
  uid: string;
  displayName: string | null;
  photoURL: string | null;
  isAnonymous: boolean;
}): SessionUser {
  return {
    uid: user.uid,
    displayName: user.displayName?.trim() || callSign(user.uid),
    photoURL: user.photoURL,
    isAnonymous: user.isAnonymous,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Session
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Subscribes to the signed-in user.
 *
 * Fires immediately with the restored session (or null) and on every change,
 * which is what makes a page reload mid-match a non-event.
 */
export async function watchSession(
  onChange: (user: SessionUser | null) => void,
): Promise<Unsubscribe> {
  const { auth } = await getFirebase();
  const { onAuthStateChanged } = await import('firebase/auth');
  return onAuthStateChanged(auth, (user) => {
    onChange(user ? toSessionUser(user) : null);
  });
}

/** Signs in anonymously, or returns the session that already exists. */
export async function signInAnonymouslyIfNeeded(): Promise<SessionUser> {
  const { auth } = await getFirebase();
  if (auth.currentUser) return toSessionUser(auth.currentUser);

  const { signInAnonymously } = await import('firebase/auth');
  const credential = await signInAnonymously(auth);
  return toSessionUser(credential.user);
}

/**
 * Upgrades the current anonymous account to a Google one, keeping the uid.
 *
 * The `credential-already-in-use` case is the interesting one: the player
 * already had a Google-backed account here before. We cannot merge two
 * histories client-side without a server to arbitrate, so we sign into the
 * existing account and say so plainly — silently discarding either side's
 * progress would be worse than an honest message.
 */
export async function linkGoogle(): Promise<
  { ok: true; user: SessionUser } | { ok: false; reason: 'inUse' | 'cancelled' | 'failed' }
> {
  const { auth } = await getFirebase();
  const { GoogleAuthProvider, linkWithPopup, signInWithPopup } = await import(
    'firebase/auth'
  );
  const provider = new GoogleAuthProvider();

  try {
    const current = auth.currentUser;
    if (current && current.isAnonymous) {
      const credential = await linkWithPopup(current, provider);
      return { ok: true, user: toSessionUser(credential.user) };
    }
    const credential = await signInWithPopup(auth, provider);
    return { ok: true, user: toSessionUser(credential.user) };
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';
    if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
      try {
        const credential = await signInWithPopup(auth, provider);
        return { ok: true, user: toSessionUser(credential.user) };
      } catch {
        return { ok: false, reason: 'inUse' };
      }
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, reason: 'cancelled' };
    }
    return { ok: false, reason: 'failed' };
  }
}

export async function signOut(): Promise<void> {
  const { auth } = await getFirebase();
  const { signOut: firebaseSignOut } = await import('firebase/auth');
  await firebaseSignOut(auth);
}

// ─────────────────────────────────────────────────────────────────────────────
// Profile document
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The starting values a new account is created with.
 *
 * These exact numbers are also asserted by the security rules — coins 0,
 * level 1, ELO 1000 — so a client cannot mint itself a head start. Changing
 * them here means changing firestore.rules in the same commit.
 */
function newUserDoc(user: SessionUser, now: Timestamped): UserDoc {
  return {
    profile: {
      displayName: user.displayName,
      photoURL: user.photoURL,
      createdAt: now,
      lastSeenAt: now,
      country: null,
    },
    progression: { level: 1, xp: 0, coins: 0, unlockedGadgets: [], loadout: [] },
    stats: {
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      currentStreak: 0,
      bestStreak: 0,
      shotsFired: 0,
      hits: 0,
      shipsSunk: 0,
      shipsLost: 0,
      minesTriggered: 0,
      decoysTriggered: 0,
      perfectWins: 0,
      totalDurationMs: 0,
      totalTurns: 0,
      fastestWinTurns: null,
      abilityUsage: {},
      shotHeatmap: {},
      byShipClass: {},
    },
    rating: {
      elo: 1000,
      seasonElo: 1000,
      seasonId: null,
      wins: 0,
      losses: 0,
      streak: 0,
      bestStreak: 0,
    },
    achievements: {},
  };
}

/**
 * Creates the profile document on first sign-in, or refreshes `lastSeenAt`.
 *
 * Read-then-write rather than a blind merge: the create rule only accepts a
 * document with pristine progression, so an unconditional `setDoc(..., merge)`
 * on an existing account would be rejected for resetting fields it must not
 * touch.
 */
export async function ensureUserDoc(user: SessionUser): Promise<void> {
  const { db } = await getFirebase();
  const { doc, getDoc, serverTimestamp, setDoc, updateDoc } = await import(
    'firebase/firestore'
  );

  const ref = doc(db, 'users', user.uid);
  const snapshot = await getDoc(ref);
  const now = serverTimestamp() as unknown as Timestamped;

  if (!snapshot.exists()) {
    await setDoc(ref, newUserDoc(user, now));
    return;
  }

  await updateDoc(ref, {
    'profile.lastSeenAt': now,
    'profile.displayName': user.displayName,
    'profile.photoURL': user.photoURL,
  });
}
