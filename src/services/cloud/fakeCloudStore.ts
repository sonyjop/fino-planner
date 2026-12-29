import { FAKE_CLOUD_DATA_KEY, FAKE_DENIED_KEY, FAKE_OFFLINE_KEY, FAKE_USER_KEY } from '../identity/fakeKeys';
import { CloudError, type CloudCollection, type CloudDocument, type CloudStore } from './CloudStore';

// Stands in for Firestore in the e2e build, where no real account can be reached. It is
// reachable only through `index.ts` when the mode is "e2e"; no other build contains it.

type Cloud = Record<string, Partial<Record<CloudCollection, Record<string, CloudDocument>>>>;

function newestSyncedAt(cloud: Cloud): number {
  let newest = 0;
  for (const collections of Object.values(cloud)) {
    for (const documents of Object.values(collections)) {
      for (const doc of Object.values(documents ?? {})) newest = Math.max(newest, Number(doc.syncedAt ?? 0));
    }
  }
  return newest;
}

const FAKE_UID = 'e2e-user';

export const fakeCloudStore: CloudStore = {
  async currentUid() {
    return localStorage.getItem(FAKE_USER_KEY) ? FAKE_UID : null;
  },

  async putDocument(uid, collection, doc) {
    if (localStorage.getItem(FAKE_OFFLINE_KEY) === '1') throw new CloudError('offline');
    if (localStorage.getItem(FAKE_DENIED_KEY) === '1') throw new CloudError('denied');
    const cloud = JSON.parse(localStorage.getItem(FAKE_CLOUD_DATA_KEY) ?? '{}') as Cloud;
    const documents = ((cloud[uid] ??= {})[collection] ??= {});
    const theirs = documents[doc.id]?.changedAt;
    if (theirs !== undefined && theirs > doc.changedAt) return 'skipped';
    if (!documents[doc.id] && doc.deleted) return 'skipped';
    // The e2e clock is fixed, so the stand-in orders stored changes with a counter instead.
    documents[doc.id] = { ...doc, syncedAt: String(newestSyncedAt(cloud) + 1).padStart(12, '0') };
    localStorage.setItem(FAKE_CLOUD_DATA_KEY, JSON.stringify(cloud));
    return 'written';
  },
  async listChanges(uid, collection, after) {
    if (localStorage.getItem(FAKE_OFFLINE_KEY) === '1') throw new CloudError('offline');
    if (localStorage.getItem(FAKE_DENIED_KEY) === '1') throw new CloudError('denied');
    const cloud = JSON.parse(localStorage.getItem(FAKE_CLOUD_DATA_KEY) ?? '{}') as Cloud;
    return Object.values(cloud[uid]?.[collection] ?? {})
      .filter((doc) => !after || (doc.syncedAt ?? '') > after)
      .sort((a, b) => (a.syncedAt ?? '').localeCompare(b.syncedAt ?? ''))
      .map((doc) => ({ ...doc }));
  },
};
