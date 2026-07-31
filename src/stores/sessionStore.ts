/**
 * The signed-in player.
 *
 * Deliberately lazy: nothing here touches the network until an online feature
 * is opened for the first time. The offline game must stay playable — and fast
 * to load — on a build with no Firebase configuration at all, which is exactly
 * what a fork of this repo gets before it sets up its own project.
 */

import { create } from 'zustand';
import { isOnlineEnabled } from '@/services/firebase/client';
import {
  ensureUserDoc,
  linkGoogle,
  signInAnonymouslyIfNeeded,
  signOut,
  watchSession,
  type SessionUser,
  type Unsubscribe,
} from '@/services/firebase/auth';

export type SessionStatus =
  /** Never asked for a session — the normal state during an offline match. */
  | 'idle'
  | 'connecting'
  | 'ready'
  /** The build has no Firebase project; online features stay hidden. */
  | 'unavailable'
  | 'error';

export interface SessionStore {
  status: SessionStatus;
  user: SessionUser | null;
  /** i18n key, set when something went wrong the player should know about. */
  error: string | null;
  /** True while a Google popup is open, to keep the button from re-firing. */
  upgrading: boolean;

  /** Starts (or restores) a session. Safe to call repeatedly. */
  connect(): Promise<SessionUser | null>;
  upgradeToGoogle(): Promise<void>;
  disconnect(): Promise<void>;
  clearError(): void;
}

let unsubscribe: Unsubscribe | null = null;
/** In-flight connect, so two components mounting at once share one sign-in. */
let pending: Promise<SessionUser | null> | null = null;

export const useSessionStore = create<SessionStore>((set, get) => ({
  status: isOnlineEnabled() ? 'idle' : 'unavailable',
  user: null,
  error: null,
  upgrading: false,

  async connect() {
    if (!isOnlineEnabled()) {
      set({ status: 'unavailable' });
      return null;
    }
    if (get().status === 'ready' && get().user) return get().user;
    if (pending) return pending;

    set({ status: 'connecting', error: null });

    pending = (async () => {
      try {
        // Watch first: the listener fires with the restored session before the
        // anonymous sign-in would create a second one.
        if (!unsubscribe) {
          unsubscribe = await watchSession((user) => {
            set({ user, status: user ? 'ready' : 'idle' });
          });
        }

        const user = await signInAnonymouslyIfNeeded();
        set({ user, status: 'ready' });

        // The profile document is not on the critical path — a failure here
        // must not block the player from opening the lobby.
        void ensureUserDoc(user).catch(() => {
          set({ error: 'online.profileFailed' });
        });

        return user;
      } catch {
        set({ status: 'error', error: 'online.signInFailed' });
        return null;
      } finally {
        pending = null;
      }
    })();

    return pending;
  },

  async upgradeToGoogle() {
    if (get().upgrading) return;
    set({ upgrading: true, error: null });

    const result = await linkGoogle();
    if (result.ok) {
      set({ user: result.user, status: 'ready', upgrading: false });
      void ensureUserDoc(result.user).catch(() => {});
      return;
    }

    set({
      upgrading: false,
      error:
        result.reason === 'cancelled'
          ? null
          : result.reason === 'inUse'
            ? 'online.accountInUse'
            : 'online.linkFailed',
    });
  },

  async disconnect() {
    unsubscribe?.();
    unsubscribe = null;
    await signOut().catch(() => {});
    set({ user: null, status: 'idle' });
  },

  clearError() {
    set({ error: null });
  },
}));
