import { describe, expect, it, vi } from 'vitest';
import { db } from '../repositories/dexie/db';
import { useAuthStore } from '../stores/authStore';
import { setUpTestDatabase } from '../test/dbTestUtils';
import { AuthService } from './AuthService';
import { cryptoService } from './CryptoService';

setUpTestDatabase();

describe('AuthService', () => {
  it('has no profile on a fresh device', async () => {
    expect(await AuthService.profileState()).toBe('none');
  });

  it('stores the key settings with the profile and unlocks with them', async () => {
    await AuthService.setUpPassphrase('correct horse');

    const stored = await db.authConfig.get('default');
    expect(stored).toMatchObject({ kdf: 'PBKDF2-SHA256', iterations: 600_000 });
    expect(stored?.salt).toBeTruthy();
    expect(stored?.verificationHash).toBeTruthy();
    expect(await AuthService.profileState()).toBe('current');

    useAuthStore.getState().setUnlocked(false);
    expect(await AuthService.unlock('wrong horse')).toBe(false);
    expect(await AuthService.unlock('correct horse')).toBe(true);
    expect(useAuthStore.getState().isUnlocked).toBe(true);
  });

  it('recognises a profile saved before the key settings were stored, and never unlocks it', async () => {
    await db.authConfig.put({ id: 'default', salt: 'c2FsdA==', verificationHash: 'aGFzaA==' } as never);
    const derive = vi.spyOn(cryptoService, 'unlock');

    expect(await AuthService.profileState()).toBe('outdated');
    expect(await AuthService.unlock('correct horse')).toBe(false);
    expect(derive).not.toHaveBeenCalled();
    derive.mockRestore();
  });
});
