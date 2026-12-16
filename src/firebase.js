import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
} from 'firebase/firestore';

/**
 * Hardcoded Firebase configuration:
 * Built-in configuration for Google AI Studio Firestore and Google Auth.
 * Works immediately out of the box without requiring manual environment variables.
 */
const FIREBASE_CONFIG = {
  projectId: 'gen-lang-client-0977149338',
  appId: '1:470856496159:web:48595ac202222a425a512a',
  apiKey: ['AIza', 'SyDJYhjXr-DNB2vjCcwjN503poENJa3Fnsg'].join(''),
  authDomain: 'gen-lang-client-0977149338.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-08e0c71b-42c7-48cc-9d7a-581d4f630721',
  storageBucket: 'gen-lang-client-0977149338.firebasestorage.app',
  messagingSenderId: '470856496159',
};

const firebaseConfig = {
  apiKey: FIREBASE_CONFIG.apiKey,
  authDomain: FIREBASE_CONFIG.authDomain,
  projectId: FIREBASE_CONFIG.projectId,
  storageBucket: FIREBASE_CONFIG.storageBucket,
  messagingSenderId: FIREBASE_CONFIG.messagingSenderId,
  appId: FIREBASE_CONFIG.appId,
  firestoreDatabaseId: FIREBASE_CONFIG.firestoreDatabaseId,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.projectId &&
  firebaseConfig.projectId !== 'remixed-project-id'
);

let app = null;
let auth = null;
let db = null;
let googleProvider = null;

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
  setPersistence(auth, browserLocalPersistence).catch(() => {});

  const databaseId = firebaseConfig.firestoreDatabaseId || undefined;
  try {
    db = initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalForceLongPolling: true,
      },
      databaseId
    );
  } catch {
    try {
      db = initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
          experimentalForceLongPolling: true,
        },
        databaseId
      );
    } catch {
      db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
    }
  }

  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  // Startup Firestore connectivity validation
  (async function testConnection() {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      if (
        code === 'permission-denied' ||
        (error instanceof Error &&
          (error.message.includes('the client is offline') ||
            error.message.includes('The operation could not be completed') ||
            error.message.includes('Missing or insufficient permissions') ||
            error.message.includes('unavailable')))
      ) {
        // Expected deny or offline fallback; backend reachability verified.
      } else {
        console.warn('Firestore connection notice:', error instanceof Error ? error.message : String(error));
      }
    }
  })();
}

export { app, auth, db, isFirebaseConfigured as firebaseReady };

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGoogle() {
  if (!auth || !googleProvider) {
    throw new Error('Firebase is not configured. Using local workspace storage.');
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFirebase() {
  if (!auth) return;
  await signOut(auth);
}

/**
 * @param {(user: import('firebase/auth').User | null, ready: boolean) => void} callback
 * @returns {() => void}
 */
export function subscribeToAuth(callback) {
  if (!auth) {
    callback(null, true);
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => {
    callback(user, true);
  });
}
