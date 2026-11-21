import type { KeyProfile } from '../../models/KeyProfile';
import {
  FAKE_CANCEL_KEY,
  FAKE_CLOUD_KEY,
  FAKE_DENIED_KEY,
  FAKE_EMAIL,
  FAKE_OFFLINE_KEY,
  FAKE_USER_KEY,
} from './fakeKeys';
import { IdentityError, type IdentityService, type SignedInUser } from './IdentityService';

// Stands in for Google and Firebase in the e2e build, which can't sign in to a real account.
// It is reachable only through `index.ts` when the mode is "e2e"; no other build contains it.

const USER: SignedInUser = { uid: 'e2e-user', email: FAKE_EMAIL, providerName: 'Google' };

function offline(): boolean {
  return localStorage.getItem(FAKE_OFFLINE_KEY) === '1';
}

function readCloud(): Record<string, KeyProfile> {
  return JSON.parse(localStorage.getItem(FAKE_CLOUD_KEY) ?? '{}') as Record<string, KeyProfile>;
}

export const fakeIdentity: IdentityService = {
  async currentUser() {
    return localStorage.getItem(FAKE_USER_KEY) ? USER : null;
  },

  async signIn() {
    if (offline()) throw new IdentityError('offline');
    if (localStorage.getItem(FAKE_CANCEL_KEY) === '1') {
      localStorage.removeItem(FAKE_CANCEL_KEY);
      throw new IdentityError('cancelled');
    }
    localStorage.setItem(FAKE_USER_KEY, '1');
    return USER;
  },

  async signOut() {
    localStorage.removeItem(FAKE_USER_KEY);
  },

  async fetchProfile(uid) {
    if (offline()) throw new IdentityError('offline');
    if (localStorage.getItem(FAKE_DENIED_KEY) === '1') throw new IdentityError('denied');
    return readCloud()[uid] ?? null;
  },

  async createProfile(uid, profile) {
    if (offline()) throw new IdentityError('offline');
    const cloud = readCloud();
    if (cloud[uid]) throw new IdentityError('denied');
    localStorage.setItem(FAKE_CLOUD_KEY, JSON.stringify({ ...cloud, [uid]: profile }));
  },
};
