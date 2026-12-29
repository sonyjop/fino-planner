import { collection as collectionRef, doc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, Timestamp, where, type QueryConstraint, type QueryDocumentSnapshot } from 'firebase/firestore/lite';
import { auth, firestore } from '../identity/firebaseApp';
import { CloudError, type CloudCollection, type CloudDocument, type CloudStore } from './CloudStore';

const PAGE = 300;

function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
}

function translate(error: unknown): CloudError {
  const code = errorCode(error);
  if (code === 'unavailable' || code === 'failed-precondition' || code === 'deadline-exceeded' || code === 'auth/network-request-failed') {
    return new CloudError('offline');
  }
  // Rejected writes surface as permission-denied; so does a session that has expired.
  if (code === 'permission-denied' || code === 'unauthenticated') return new CloudError('denied');
  if (error instanceof TypeError) return new CloudError('offline'); // fetch failed
  return new CloudError('failed', code || undefined);
}

export const firebaseCloudStore: CloudStore = {
  async currentUid() {
    await auth.authStateReady();
    return auth.currentUser?.uid ?? null;
  },

  async putDocument(uid: string, collection: CloudCollection, document: CloudDocument) {
    const ref = doc(firestore, 'users', uid, collection, document.id);
    try {
      return await runTransaction(firestore, async (transaction) => {
        const existing = await transaction.get(ref);
        const theirs = existing.exists() ? (existing.data() as Partial<CloudDocument>).changedAt : undefined;
        if (theirs !== undefined && theirs > document.changedAt) return 'skipped' as const;
        // A deletion marker for a record the cloud never held has nothing to record.
        if (!existing.exists() && document.deleted) return 'skipped' as const;
        const data: Record<string, unknown> = { ...document, syncedAt: serverTimestamp() };
        for (const key of Object.keys(data)) if (data[key] === undefined) delete data[key];
        transaction.set(ref, data);
        return 'written' as const;
      });
    } catch (error) {
      throw translate(error);
    }
  },
  async listChanges(uid: string, collection: CloudCollection, after?: string) {
    const documents: CloudDocument[] = [];
    try {
      const constraints: QueryConstraint[] = [];
      if (after) constraints.push(where('syncedAt', '>', Timestamp.fromDate(new Date(after))));
      constraints.push(orderBy('syncedAt'));
      let last: QueryDocumentSnapshot | undefined;
      for (;;) {
        const page = await getDocs(
          query(collectionRef(firestore, 'users', uid, collection), ...constraints, ...(last ? [startAfter(last)] : []), limit(PAGE)),
        );
        for (const snapshot of page.docs) {
          const data = snapshot.data() as Partial<CloudDocument> & { syncedAt?: Timestamp };
          documents.push({
            id: snapshot.id,
            changedAt: String(data.changedAt),
            deleted: data.deleted === true,
            schemaVersion: Number(data.schemaVersion ?? 1),
            cipherPayload: data.cipherPayload,
            iv: data.iv,
            syncedAt: data.syncedAt?.toDate().toISOString(),
          });
        }
        if (page.docs.length < PAGE) break;
        last = page.docs[page.docs.length - 1];
      }
    } catch (error) {
      throw translate(error);
    }
    return documents;
  },
};
