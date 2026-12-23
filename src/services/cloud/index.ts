import type { CloudStore } from './CloudStore';

export * from './CloudStore';

/**
 * The cloud store, loaded on demand like the sign-in service, so the Firebase code is fetched
 * only when there is something to upload. The e2e stand-in is chosen by a build-time constant,
 * so every other build drops it.
 */
export async function getCloudStore(): Promise<CloudStore> {
  if (import.meta.env.MODE === 'e2e') return (await import('./fakeCloudStore')).fakeCloudStore;
  return (await import('./firebaseCloudStore')).firebaseCloudStore;
}
