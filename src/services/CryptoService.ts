// Key derivation & encrypt/decrypt primitives — architecture.md §8.2.
// The derived data key lives only in memory for the session; it is never persisted.

import type { KeyProfile } from '../models/KeyProfile';

export const DEFAULT_ITERATIONS = 600_000;

function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (const byte of arr) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * One slow PBKDF2 run gives a master secret; HKDF splits it into the verification hash and
 * the data key, so neither can be derived from the other.
 */
async function deriveSecrets(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<{ verificationHash: string; dataKey: CryptoKey }> {
  const encoder = new TextEncoder();
  // NFKC: the same passphrase typed on another device's keyboard may arrive in another Unicode form.
  const passphraseBytes = encoder.encode(passphrase.normalize('NFKC'));
  const passphraseKey = await crypto.subtle.importKey('raw', passphraseBytes, 'PBKDF2', false, ['deriveBits']);
  const master = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    passphraseKey,
    256,
  );
  const masterKey = await crypto.subtle.importKey('raw', master, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const hkdf = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt, info: encoder.encode(info) });

  const verificationBits = await crypto.subtle.deriveBits(hkdf('verify'), masterKey, 256);
  const dataKey = await crypto.subtle.deriveKey(hkdf('data'), masterKey, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  return { verificationHash: toBase64(verificationBits), dataKey };
}

export class CryptoService {
  private dataKey: CryptoKey | null = null;

  get isUnlocked(): boolean {
    return this.dataKey !== null;
  }

  /** First run: generates a salt, derives + holds the session key, returns the profile to persist. */
  async setUpPassphrase(passphrase: string, iterations = DEFAULT_ITERATIONS): Promise<KeyProfile> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const { verificationHash, dataKey } = await deriveSecrets(passphrase, salt, iterations);
    this.dataKey = dataKey;
    return { kdf: 'PBKDF2-SHA256', iterations, salt: toBase64(salt), verificationHash };
  }

  /** Returning session: derives with the profile's settings, checks the hash, then holds the key. */
  async unlock(passphrase: string, profile: KeyProfile): Promise<boolean> {
    const { verificationHash, dataKey } = await deriveSecrets(
      passphrase,
      fromBase64(profile.salt),
      profile.iterations,
    );
    if (verificationHash !== profile.verificationHash) return false;
    this.dataKey = dataKey;
    return true;
  }

  lock(): void {
    this.dataKey = null;
  }

  async encrypt(plainObject: unknown): Promise<{ cipherPayload: string; iv: string }> {
    if (!this.dataKey) throw new Error('CryptoService is locked — call unlock() first');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      this.dataKey,
      new TextEncoder().encode(JSON.stringify(plainObject)),
    );
    return { cipherPayload: toBase64(ciphertext), iv: toBase64(iv) };
  }

  async decrypt<T>(cipherPayload: string, iv: string): Promise<T> {
    if (!this.dataKey) throw new Error('CryptoService is locked — call unlock() first');
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(iv) },
      this.dataKey,
      fromBase64(cipherPayload),
    );
    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  }
}

export const cryptoService = new CryptoService();
