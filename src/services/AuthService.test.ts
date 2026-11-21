import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyProfile } from '../models/KeyProfile';
import { db } from '../repositories/dexie/db';
import { useAuthStore } from '../stores/authStore';
import { setUpTestDatabase } from '../test/dbTestUtils';
import { AuthService } from './AuthService';
import { CryptoService, cryptoService } from './CryptoService';
import { IdentityError, type IdentityService, type SignedInUser } from './identity';

const identity = vi.hoisted(() => ({
  currentUser: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  fetchProfile: vi.fn(),
  createProfile: vi.fn(),
}));
vi.mock('./identity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./identity')>()),
  getIdentity: async () => identity as IdentityService,
}));

setUpTestDatabase();

const USER: SignedInUser = { uid: 'uid-1', email: 'me@example.test', providerName: 'Google' };
const ITERATIONS = 1_000;

async function otherDeviceProfile(passphrase = 'correct horse'): Promise<KeyProfile> {
  return new CryptoService().setUpPassphrase(passphrase, ITERATIONS);
}

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.getState().setUnlocked(false);
});

describe('AuthService', () => {
  describe('profile state', () => {
    it('has no profile on a fresh device', async () => {
      expect(await AuthService.profileState()).toBe('none');
    });

    it('is current for a profile with key settings and a linked account', async () => {
      await db.authConfig.put({ id: 'default', ...(await otherDeviceProfile()), uid: USER.uid });
      expect(await AuthService.profileState()).toBe('current');
    });

    it('recognises a profile saved before the key settings were stored, and never unlocks it', async () => {
      await db.authConfig.put({ id: 'default', salt: 'c2FsdA==', verificationHash: 'aGFzaA==' } as never);
      const derive = vi.spyOn(cryptoService, 'unlock');

      expect(await AuthService.profileState()).toBe('outdated');
      expect(await AuthService.unlock('correct horse')).toBe(false);
      expect(derive).not.toHaveBeenCalled();
      derive.mockRestore();
    });

    it('treats a profile that was never linked to an account as outdated', async () => {
      await db.authConfig.put({ id: 'default', ...(await otherDeviceProfile()) } as never);
      expect(await AuthService.profileState()).toBe('outdated');
      expect(await AuthService.unlock('correct horse')).toBe(false);
    });
  });

  describe('the first screen', () => {
    it('is the unlock screen on a linked device, without touching the network', async () => {
      await db.authConfig.put({ id: 'default', ...(await otherDeviceProfile()), uid: USER.uid });
      expect(await AuthService.resolveEntry()).toEqual({ step: 'unlock' });
      expect(identity.currentUser).not.toHaveBeenCalled();
      expect(identity.fetchProfile).not.toHaveBeenCalled();
    });

    it('asks to clear the site data on an outdated device', async () => {
      await db.authConfig.put({ id: 'default', salt: 'c2FsdA==', verificationHash: 'aGFzaA==' } as never);
      expect(await AuthService.resolveEntry()).toEqual({ step: 'outdated' });
    });

    it('is sign-in when nobody is signed in', async () => {
      identity.currentUser.mockResolvedValue(null);
      expect(await AuthService.resolveEntry()).toEqual({ step: 'signin' });
    });

    it('is set-up for an account without a cloud profile', async () => {
      identity.currentUser.mockResolvedValue(USER);
      identity.fetchProfile.mockResolvedValue(null);
      expect(await AuthService.resolveEntry()).toEqual({ step: 'setup', user: USER });
    });

    it('is the second-device step for an account that already has a cloud profile', async () => {
      const profile = await otherDeviceProfile();
      identity.currentUser.mockResolvedValue(USER);
      identity.fetchProfile.mockResolvedValue(profile);
      expect(await AuthService.resolveEntry()).toEqual({ step: 'join', user: USER, profile });
    });

    it('signing in goes on to the set-up or second-device step', async () => {
      identity.signIn.mockResolvedValue(USER);
      identity.fetchProfile.mockResolvedValue(null);
      expect(await AuthService.signIn('google')).toEqual({ step: 'setup', user: USER });
      expect(identity.signIn).toHaveBeenCalledWith('google');
    });

    it('refuses a cloud profile it does not recognise', async () => {
      identity.currentUser.mockResolvedValue(USER);
      identity.fetchProfile.mockResolvedValue({ salt: 'x' });
      await expect(AuthService.resolveEntry()).rejects.toMatchObject({ code: 'failed' });
    });

    it('passes a sign-in failure on, so the screen can say why', async () => {
      identity.signIn.mockRejectedValue(new IdentityError('offline'));
      await expect(AuthService.signIn('google')).rejects.toMatchObject({ code: 'offline' });
    });

    it('signs out through the identity service', async () => {
      await AuthService.signOut();
      expect(identity.signOut).toHaveBeenCalled();
    });
  });

  // These derive the real 600,000-iteration key, which can pass the 5 s default when the whole suite loads the CPU.
  describe('setting up a new account', { timeout: 30_000 }, () => {
    it('uploads exactly the four key settings, then stores them with the account and unlocks', async () => {
      identity.createProfile.mockResolvedValue(undefined);

      expect(await AuthService.setUpPassphrase('correct horse', USER.uid)).toEqual({ outcome: 'created' });

      const [uid, uploaded] = identity.createProfile.mock.calls[0];
      expect(uid).toBe(USER.uid);
      expect(Object.keys(uploaded).sort()).toEqual(['iterations', 'kdf', 'salt', 'verificationHash']);
      expect(uploaded).toMatchObject({ kdf: 'PBKDF2-SHA256', iterations: 600_000 });
      expect(JSON.stringify(uploaded)).not.toContain('correct horse');

      expect(await db.authConfig.get('default')).toEqual({ id: 'default', ...uploaded, uid: USER.uid });
      expect(useAuthStore.getState().isUnlocked).toBe(true);

      useAuthStore.getState().setUnlocked(false);
      expect(await AuthService.unlock('wrong horse')).toBe(false);
      expect(await AuthService.unlock('correct horse')).toBe(true);
    });

    it('saves nothing and drops the key when the upload fails', async () => {
      identity.createProfile.mockRejectedValue(new IdentityError('offline'));
      identity.fetchProfile.mockRejectedValue(new IdentityError('offline'));

      await expect(AuthService.setUpPassphrase('correct horse', USER.uid)).rejects.toMatchObject({ code: 'offline' });

      expect(await db.authConfig.get('default')).toBeUndefined();
      expect(cryptoService.isUnlocked).toBe(false);
      expect(useAuthStore.getState().isUnlocked).toBe(false);
    });

    it('keeps the profile another device created meanwhile and moves to the second-device step', async () => {
      const winner = await otherDeviceProfile('the other passphrase');
      identity.createProfile.mockRejectedValue(new IdentityError('denied'));
      identity.fetchProfile.mockResolvedValue(winner);

      expect(await AuthService.setUpPassphrase('correct horse', USER.uid)).toEqual({ outcome: 'exists', profile: winner });

      expect(await db.authConfig.get('default')).toBeUndefined();
      expect(cryptoService.isUnlocked).toBe(false);
    });
  });

  describe('setting up a second device', () => {
    it('unlocks with the same passphrase and stores the cloud profile with the account', async () => {
      const profile = await otherDeviceProfile();

      expect(await AuthService.joinWithPassphrase('correct horse', profile, USER.uid)).toBe(true);

      expect(await db.authConfig.get('default')).toEqual({ id: 'default', ...profile, uid: USER.uid });
      expect(useAuthStore.getState().isUnlocked).toBe(true);
      expect(identity.createProfile).not.toHaveBeenCalled();
    });

    it('rejects a wrong passphrase and stores nothing', async () => {
      const profile = await otherDeviceProfile();

      expect(await AuthService.joinWithPassphrase('wrong horse', profile, USER.uid)).toBe(false);

      expect(await db.authConfig.get('default')).toBeUndefined();
      expect(useAuthStore.getState().isUnlocked).toBe(false);
    });
  });
});
