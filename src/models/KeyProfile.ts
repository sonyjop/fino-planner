/**
 * What a device needs, besides the passphrase, to derive the same key (architecture.md §8.2).
 * Stored locally; uploaded to /users/{uid} in F1b so a second device can unlock.
 */
export interface KeyProfile {
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  verificationHash: string;
}
