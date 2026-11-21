import type { KeyProfile } from '../models/KeyProfile';
import { db, type AuthConfigRecord } from '../repositories/dexie/db';
import { useAuthStore } from '../stores/authStore';
import { cryptoService } from './CryptoService';
import { IdentityError, getIdentity, type SignedInUser } from './identity';

/**
 * `outdated`: a profile saved before the key settings were stored (Build F1a) or before the
 * device was linked to an account (Build F1b). Its data isn't migrated: the device is asked to
 * start again (clean-database policy).
 */
export type ProfileState = 'none' | 'current' | 'outdated';

/** What the unlock screen shows first (architecture.md §8.2, §8.5). */
export type EntryStep =
  | { step: 'unlock' }
  | { step: 'outdated' }
  | { step: 'signin' }
  | { step: 'setup'; user: SignedInUser }
  | { step: 'join'; user: SignedInUser; profile: KeyProfile };

export type SetUpOutcome = { outcome: 'created' } | { outcome: 'exists'; profile: KeyProfile };

function hasKeySettings(profile: Partial<KeyProfile>): boolean {
  return profile.kdf === 'PBKDF2-SHA256' && Number.isInteger(profile.iterations) && (profile.iterations ?? 0) > 0;
}

function isCurrent(config: AuthConfigRecord): boolean {
  return hasKeySettings(config) && typeof config.uid === 'string' && config.uid.length > 0;
}

async function afterSignIn(user: SignedInUser): Promise<EntryStep> {
  const profile = await (await getIdentity()).fetchProfile(user.uid);
  if (!profile) return { step: 'setup', user };
  if (!hasKeySettings(profile)) throw new IdentityError('failed', 'The key profile in this account is not recognised');
  return { step: 'join', user, profile };
}

export const AuthService = {
  async profileState(): Promise<ProfileState> {
    const config = await db.authConfig.get('default');
    if (!config) return 'none';
    return isCurrent(config) ? 'current' : 'outdated';
  },

  /** Decides the first screen. A linked device never touches the network or loads the Firebase code. */
  async resolveEntry(): Promise<EntryStep> {
    const state = await AuthService.profileState();
    if (state === 'current') return { step: 'unlock' };
    if (state === 'outdated') return { step: 'outdated' };
    const user = await (await getIdentity()).currentUser();
    return user ? afterSignIn(user) : { step: 'signin' };
  },

  async signIn(providerId: string): Promise<EntryStep> {
    return afterSignIn(await (await getIdentity()).signIn(providerId));
  },

  async signOut(): Promise<void> {
    await (await getIdentity()).signOut();
  },

  /**
   * New account: uploads the key profile first and saves it here only once that worked, so a
   * failed upload leaves the device as it was. If the account got a profile meanwhile, that one
   * is kept and returned for the second-device step.
   */
  async setUpPassphrase(passphrase: string, uid: string): Promise<SetUpOutcome> {
    const profile = await cryptoService.setUpPassphrase(passphrase);
    const identity = await getIdentity();
    try {
      await identity.createProfile(uid, profile);
    } catch (error) {
      cryptoService.lock();
      const existing = await identity.fetchProfile(uid).catch(() => null);
      if (existing && hasKeySettings(existing)) return { outcome: 'exists', profile: existing };
      throw error;
    }
    await db.authConfig.put({ id: 'default', ...profile, uid });
    useAuthStore.getState().setUnlocked(true);
    return { outcome: 'created' };
  },

  /** Existing account on a new device: the same passphrase derives the same key from the cloud profile. */
  async joinWithPassphrase(passphrase: string, profile: KeyProfile, uid: string): Promise<boolean> {
    const ok = await cryptoService.unlock(passphrase, profile);
    if (!ok) return false;
    await db.authConfig.put({ id: 'default', ...profile, uid });
    useAuthStore.getState().setUnlocked(true);
    return true;
  },

  async unlock(passphrase: string): Promise<boolean> {
    const config = await db.authConfig.get('default');
    if (!config || !isCurrent(config)) return false;
    const ok = await cryptoService.unlock(passphrase, config);
    if (ok) useAuthStore.getState().setUnlocked(true);
    return ok;
  },

  /** Reloads the page, so the key, the decrypted data in the stores and any open sheet are all dropped. */
  lock(): void {
    cryptoService.lock();
    window.location.reload();
  },
};
