import type { FirebaseApp } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

export declare const app: FirebaseApp | null;
export declare const auth: Auth | null;
export declare const db: Firestore | null;
export declare const isFirebaseConfigured: boolean;
export declare const firebaseReady: boolean;

export declare const OperationType: {
  readonly CREATE: 'create';
  readonly UPDATE: 'update';
  readonly DELETE: 'delete';
  readonly LIST: 'list';
  readonly GET: 'get';
  readonly WRITE: 'write';
};

export declare function handleFirestoreError(
  error: unknown,
  operationType: string,
  path: string | null
): never;

export declare function signInWithGoogle(): Promise<User>;
export declare function signOutFirebase(): Promise<void>;
export declare function subscribeToAuth(
  callback: (user: User | null, ready: boolean) => void
): () => void;
