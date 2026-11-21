import type { KeyProfile } from '../../models/KeyProfile';

/**
 * Who is signed in. The uid is the only identity: never key anything on the email, because a
 * person who signs in another way gets another uid unless the accounts are linked.
 */
export interface SignedInUser {
  uid: string;
  email?: string;
  providerName: string;
}

export interface SignInProvider {
  id: string;
  label: string;
}

/** The sign-in buttons. Adding a provider here and in `firebaseIdentity.ts` is all a new one takes. */
export const SIGN_IN_PROVIDERS: SignInProvider[] = [{ id: 'google', label: 'Continue with Google' }];

export type IdentityErrorCode = 'cancelled' | 'offline' | 'denied' | 'failed';

export class IdentityError extends Error {
  constructor(readonly code: IdentityErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'IdentityError';
  }
}

/** Sign-in plus the cloud copy of the key profile at /users/{uid} (architecture.md §10). */
export interface IdentityService {
  /** The user this device is still signed in as, if any. */
  currentUser(): Promise<SignedInUser | null>;
  signIn(providerId: string): Promise<SignedInUser>;
  signOut(): Promise<void>;
  fetchProfile(uid: string): Promise<KeyProfile | null>;
  /** Create-only: the cloud rules refuse to replace or delete an existing profile. */
  createProfile(uid: string, profile: KeyProfile): Promise<void>;
}
