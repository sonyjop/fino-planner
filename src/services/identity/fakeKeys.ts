// Browser-storage keys of the sign-in stand-in used by the e2e build (`--mode e2e`) only.
// Kept apart from `fakeIdentity.ts` so the Playwright steps can import them.
export const FAKE_USER_KEY = 'finoPlanner.fake.user';
export const FAKE_CLOUD_KEY = 'finoPlanner.fake.cloud';
export const FAKE_OFFLINE_KEY = 'finoPlanner.fake.offline';
export const FAKE_DENIED_KEY = 'finoPlanner.fake.denied';
export const FAKE_CANCEL_KEY = 'finoPlanner.fake.cancel';
export const FAKE_EMAIL = 'e2e-user@example.test';
// The data the stand-in cloud holds (`{ [uid]: { [collection]: { [id]: document } } }`), read by the cloud-backup steps.
export const FAKE_CLOUD_DATA_KEY = 'finoPlanner.fake.cloud.docs';
