import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut as firebaseSignOut,
  type AuthProvider,
  type User,
} from 'firebase/auth';
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore/lite';
import type { KeyProfile } from '../../models/KeyProfile';
import { IdentityError, type IdentityService, type SignedInUser } from './IdentityService';

// The web config is public by design (.env); sign-in, the cloud rules and the passphrase
// protect the data, not these values.
const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});
const auth = getAuth(app);
const firestore = getFirestore(app);

const PROVIDERS: Record<string, { create: () => AuthProvider; name: string }> = {
  google: { create: () => new GoogleAuthProvider(), name: 'Google' },
};

function toUser(user: User, providerName: string): SignedInUser {
  return { uid: user.uid, email: user.email ?? undefined, providerName };
}

function providerNameOf(user: User): string {
  const id = user.providerData[0]?.providerId;
  return Object.values(PROVIDERS).find((p) => p.create().providerId === id)?.name ?? 'your account';
}

function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
}

function translate(error: unknown): IdentityError {
  const code = errorCode(error);
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return new IdentityError('cancelled');
  if (code === 'auth/network-request-failed' || code === 'unavailable' || code === 'failed-precondition') {
    return new IdentityError('offline');
  }
  if (code === 'permission-denied') return new IdentityError('denied');
  return new IdentityError('failed', code || undefined);
}

const profileRef = (uid: string) => doc(firestore, 'users', uid);

export const firebaseIdentity: IdentityService = {
  async currentUser() {
    await auth.authStateReady();
    return auth.currentUser ? toUser(auth.currentUser, providerNameOf(auth.currentUser)) : null;
  },

  async signIn(providerId) {
    const provider = PROVIDERS[providerId];
    if (!provider) throw new IdentityError('failed', `Unknown sign-in provider ${providerId}`);
    try {
      const { user } = await signInWithPopup(auth, provider.create());
      return toUser(user, provider.name);
    } catch (error) {
      throw translate(error);
    }
  },

  async signOut() {
    await firebaseSignOut(auth);
  },

  async fetchProfile(uid) {
    try {
      const snapshot = await getDoc(profileRef(uid));
      if (!snapshot.exists()) return null;
      const { kdf, iterations, salt, verificationHash } = snapshot.data() as KeyProfile;
      return { kdf, iterations, salt, verificationHash };
    } catch (error) {
      throw translate(error);
    }
  },

  async createProfile(uid, profile) {
    try {
      const { kdf, iterations, salt, verificationHash } = profile;
      await setDoc(profileRef(uid), { kdf, iterations, salt, verificationHash });
    } catch (error) {
      throw translate(error);
    }
  },
};
