import { FAKE_CLOUD_DATA_KEY, FAKE_DENIED_KEY, FAKE_OFFLINE_KEY, FAKE_USER_KEY } from '../identity/fakeKeys';
import { CloudError, type CloudCollection, type CloudDocument, type CloudStore } from './CloudStore';

// Stands in for Firestore in the e2e build, where no real account can be reached. It is
// reachable only through `index.ts` when the mode is "e2e"; no other build contains it.

type Cloud = Record<string, Partial<Record<CloudCollection, Record<string, CloudDocument>>>>;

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
    documents[doc.id] = { ...doc };
    localStorage.setItem(FAKE_CLOUD_DATA_KEY, JSON.stringify(cloud));
    return 'written';
  },
};
