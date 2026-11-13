import { db, type AuthConfigRecord } from '../repositories/dexie/db';
import { useAuthStore } from '../stores/authStore';
import { cryptoService } from './CryptoService';

/**
 * `outdated`: a profile saved before the key settings were stored (Build F1a). Its data can't
 * be read with today's key derivation, and isn't migrated: the device is asked to start again.
 */
export type ProfileState = 'none' | 'current' | 'outdated';

function isCurrent(config: AuthConfigRecord): boolean {
  return config.kdf === 'PBKDF2-SHA256' && Number.isInteger(config.iterations) && config.iterations > 0;
}

export const AuthService = {
  async profileState(): Promise<ProfileState> {
    const config = await db.authConfig.get('default');
    if (!config) return 'none';
    return isCurrent(config) ? 'current' : 'outdated';
  },

  async setUpPassphrase(passphrase: string): Promise<void> {
    const profile = await cryptoService.setUpPassphrase(passphrase);
    await db.authConfig.put({ id: 'default', ...profile });
    useAuthStore.getState().setUnlocked(true);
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
