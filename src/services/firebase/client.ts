/**
 * Firebase bootstrap.
 *
 * Lazy on purpose: the whole offline game must work — and load fast — without
 * ever touching the network. Firebase is only initialised the first time an
 * online feature is used, and it sits in its own bundle chunk (vite.config.ts).
 *
 * Config comes from build-time env vars. These keys are NOT secrets: a Firebase
 * web API key identifies the project, it does not authorise anything. Access is
 * controlled entirely by Security Rules — which is why firestore.rules is the
 * file that actually matters for safety.
 */

import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

function readConfig(): FirebaseConfig | null {
  const env = import.meta.env;
  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  };
  // Missing config is a normal state (offline-only build), not an error.
  return Object.values(config).every(Boolean) ? (config as FirebaseConfig) : null;
}

/** True when this build was given a Firebase project to talk to. */
export const isOnlineEnabled = (): boolean => readConfig() !== null;

let appPromise: Promise<{ app: FirebaseApp; auth: Auth; db: Firestore }> | null = null;

/**
 * Initialises Firebase once and caches the promise.
 * Throws if the build has no config — callers should gate on `isOnlineEnabled`.
 */
export function getFirebase(): Promise<{ app: FirebaseApp; auth: Auth; db: Firestore }> {
  if (appPromise) return appPromise;

  const config = readConfig();
  if (!config) {
    return Promise.reject(
      new Error(
        'Firebase is not configured. Copy .env.example to .env.local and fill in ' +
          'your project values, or keep playing offline.',
      ),
    );
  }

  appPromise = (async () => {
    // Dynamic imports keep Firebase out of the initial bundle entirely.
    const [{ initializeApp }, { getAuth }, { getFirestore, enableIndexedDbPersistence }] =
      await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore'),
      ]);

    const app = initializeApp(config);
    const auth = getAuth(app);
    const db = getFirestore(app);

    // Offline persistence lets a match survive a tunnel or a flaky connection;
    // the action log is replayed on reconnect. It fails in some private-mode
    // browsers and with multiple tabs open — neither is worth blocking on.
    try {
      await enableIndexedDbPersistence(db);
    } catch {
      // Degrades to network-only. Nothing else to do.
    }

    return { app, auth, db };
  })();

  return appPromise;
}
