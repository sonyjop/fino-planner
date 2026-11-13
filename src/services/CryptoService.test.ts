import { describe, expect, it } from 'vitest';
import { CryptoService } from './CryptoService';

// Fast settings for tests that don't check the iteration count itself.
const FEW_ITERATIONS = 1_000;

function bytes(base64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

describe('CryptoService', () => {
  it('sets up a profile with 600,000 PBKDF2-SHA256 iterations and a random 16-byte salt', async () => {
    const service = new CryptoService();
    const profile = await service.setUpPassphrase('correct horse');

    expect(profile).toMatchObject({ kdf: 'PBKDF2-SHA256', iterations: 600_000 });
    expect(bytes(profile.salt)).toHaveLength(16);
    expect(service.isUnlocked).toBe(true);

    const another = await new CryptoService().setUpPassphrase('correct horse', FEW_ITERATIONS);
    expect(another.salt).not.toBe(profile.salt);
  });

  it('unlocks with the right passphrase only, and then reads what was encrypted', async () => {
    const first = new CryptoService();
    const profile = await first.setUpPassphrase('correct horse', FEW_ITERATIONS);
    const sealed = await first.encrypt({ amount: 500 });

    const second = new CryptoService();
    expect(await second.unlock('wrong horse', profile)).toBe(false);
    expect(second.isUnlocked).toBe(false);
    expect(await second.unlock('correct horse', profile)).toBe(true);
    expect(await second.decrypt(sealed.cipherPayload, sealed.iv)).toEqual({ amount: 500 });
  });

  it('derives with the iteration count stored in the profile', async () => {
    const profile = await new CryptoService().setUpPassphrase('correct horse', FEW_ITERATIONS);
    expect(await new CryptoService().unlock('correct horse', { ...profile, iterations: FEW_ITERATIONS + 1 })).toBe(false);
    expect(await new CryptoService().unlock('correct horse', profile)).toBe(true);
  });

  it('unlocks with the same passphrase typed in another Unicode form', async () => {
    const composed = 'café au lait!'.normalize('NFC');
    const decomposed = composed.normalize('NFD');
    expect(decomposed).not.toBe(composed);

    const profile = await new CryptoService().setUpPassphrase(composed, FEW_ITERATIONS);
    expect(await new CryptoService().unlock(decomposed, profile)).toBe(true);
  });

  it('keeps the stored verification hash apart from the data key', async () => {
    const service = new CryptoService();
    const profile = await service.setUpPassphrase('correct horse', FEW_ITERATIONS);
    const sealed = await service.encrypt({ amount: 500 });

    const hashAsKey = await crypto.subtle.importKey('raw', bytes(profile.verificationHash), 'AES-GCM', false, ['decrypt']);
    await expect(
      crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(sealed.iv) }, hashAsKey, bytes(sealed.cipherPayload)),
    ).rejects.toThrow();
  });

  it('forgets the key when locked', async () => {
    const service = new CryptoService();
    await service.setUpPassphrase('correct horse', FEW_ITERATIONS);
    service.lock();
    expect(service.isUnlocked).toBe(false);
    await expect(service.encrypt({ amount: 1 })).rejects.toThrow('locked');
  });
});
