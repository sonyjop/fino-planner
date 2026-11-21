import type { IdentityService } from './IdentityService';

export * from './IdentityService';

/**
 * The sign-in and cloud-profile service. Loaded on demand, so a device that already holds its
 * profile unlocks without ever fetching the Firebase code. The e2e stand-in is chosen by a
 * build-time constant, so every other build drops it.
 */
export async function getIdentity(): Promise<IdentityService> {
  if (import.meta.env.MODE === 'e2e') return (await import('./fakeIdentity')).fakeIdentity;
  return (await import('./firebaseIdentity')).firebaseIdentity;
}
