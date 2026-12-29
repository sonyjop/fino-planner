import { beforeEach, describe, expect, it, vi } from 'vitest';
import { planCreate } from '../domain/rules';
import type { Transaction } from '../models/Transaction';
import { metadataRepository, ruleRepository, transactionRepository } from '../repositories';
import { db } from '../repositories/dexie/db';
import { setUpTestDatabase } from '../test/dbTestUtils';
import { CloudError, type CloudCollection, type CloudDocument, type CloudStore } from './cloud';
import { cryptoService } from './CryptoService';
import { SyncService } from './SyncService';

// An in-memory account standing in for Firestore, with the same "skip if the cloud is newer" rule.
const cloud = {
  uid: 'u1' as string | null,
  fail: undefined as CloudError | undefined,
  docs: new Map<string, CloudDocument>(),
  puts: 0,
  seq: 0,
  syncedAt: new Map<string, string>(),
  listed: [] as (string | undefined)[],
};

const store: CloudStore = {
  async currentUid() {
    return cloud.uid;
  },
  async putDocument(uid: string, collection: CloudCollection, doc: CloudDocument) {
    if (cloud.fail) throw cloud.fail;
    cloud.puts += 1;
    const key = `${uid}/${collection}/${doc.id}`;
    const theirs = cloud.docs.get(key);
    if (theirs && theirs.changedAt > doc.changedAt) return 'skipped';
    if (!theirs && doc.deleted) return 'skipped';
    cloud.docs.set(key, doc);
    cloud.syncedAt.set(key, String(++cloud.seq).padStart(6, '0'));
    return 'written';
  },
  async listChanges(uid: string, collection: CloudCollection, after?: string) {
    if (cloud.fail) throw cloud.fail;
    cloud.listed.push(after);
    return [...cloud.docs.entries()]
      .filter(([key]) => key.startsWith(`${uid}/${collection}/`))
      .map(([key, doc]) => ({ ...doc, syncedAt: cloud.syncedAt.get(key)! }))
      .filter((doc) => !after || doc.syncedAt > after)
      .sort((a, b) => a.syncedAt.localeCompare(b.syncedAt));
  },
};

vi.mock('./cloud', async (original) => ({ ...(await original<typeof import('./cloud')>()), getCloudStore: async () => store }));
vi.mock('./identity', () => ({ getIdentity: async () => ({ signIn: vi.fn() }) }));

setUpTestDatabase();

beforeEach(() => {
  cloud.uid = 'u1';
  cloud.fail = undefined;
  cloud.docs.clear();
  cloud.puts = 0;
  cloud.seq = 0;
  cloud.syncedAt.clear();
  cloud.listed = [];
  vi.restoreAllMocks();
});

const transaction = (id: string, title = 'Rent'): Transaction => ({
  id, title, plannedAmount: 24000, type: 'expense', subCategoryId: 'sub-rent', date: '2026-11-05', statusKind: 'planned',
  monthKey: '2026-11', year: 2026, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
});

const waiting = () => db.syncOutbox.count();
const docsIn = (collection: CloudCollection) => [...cloud.docs.entries()].filter(([k]) => k.includes(`/${collection}/`)).map(([, v]) => v);

describe('the outbox', () => {
  it('queues a save in the same step, one entry per record', async () => {
    await transactionRepository.save(transaction('t1'));
    await transactionRepository.save(transaction('t1', 'Rent v2'));
    await transactionRepository.save(transaction('t2'));
    const entries = await db.syncOutbox.toArray();
    expect(entries.map((e) => `${e.entityType}:${e.entityId}:${e.op}`).sort()).toEqual(['transaction:t1:upsert', 'transaction:t2:upsert']);
  });

  it('turns a delete into the record’s one entry', async () => {
    await transactionRepository.save(transaction('t1'));
    await transactionRepository.delete('t1');
    expect((await db.syncOutbox.toArray()).map((e) => e.op)).toEqual(['delete']);
  });

  it('queues a rule once, and each month it recorded', async () => {
    const change = planCreate(
      { name: 'Rent', type: 'expense', subCategoryId: 'sub-rent', amount: 24000, repeats: 'monthly', dayOfMonth: 5, startDate: '2026-09-01' },
      { now: '2026-11-07T10:00:00.000Z', today: '2026-11-07', newId: () => crypto.randomUUID() },
    );
    await ruleRepository.commit({ ...change, transactions: [transaction('t1')] });
    const entries = (await db.syncOutbox.toArray()).map((e) => e.entityType).sort();
    expect(entries).toEqual(['rule', 'transaction']);
  });

  it('writes nothing to the outbox when the save fails', async () => {
    await expect(ruleRepository.commit({ deleteGroupId: 'missing', expectedRevision: 1 })).rejects.toThrow();
    expect(await waiting()).toBe(0);
  });
});

describe('SyncService', () => {
  it('uploads a record whole and encrypted, then clears its entry', async () => {
    await transactionRepository.save(transaction('t1'));
    await SyncService.syncNow();

    const [doc] = docsIn('transactions');
    expect(Object.keys(doc).sort()).toEqual(['changedAt', 'cipherPayload', 'deleted', 'id', 'iv', 'schemaVersion']);
    expect(JSON.stringify(doc)).not.toContain('Rent');
    expect(await cryptoService.decrypt<Transaction>(doc.cipherPayload!, doc.iv!)).toEqual(transaction('t1'));
    expect(await waiting()).toBe(0);
    expect(SyncService.getStatus()).toMatchObject({ state: 'synced', waiting: 0 });
  });

  it('uploads several edits once, as the record stands', async () => {
    await transactionRepository.save(transaction('t1', 'First'));
    await transactionRepository.save(transaction('t1', 'Second'));
    await SyncService.syncNow();
    expect(cloud.puts).toBe(1);
    const [doc] = docsIn('transactions');
    expect((await cryptoService.decrypt<Transaction>(doc.cipherPayload!, doc.iv!)).title).toBe('Second');
  });

  it('stamps the cloud copy with when the change was made', async () => {
    await transactionRepository.save(transaction('t1'));
    const [entry] = await db.syncOutbox.toArray();
    await SyncService.syncNow();
    expect(docsIn('transactions')[0].changedAt).toBe(entry.createdAt);
  });

  it('leaves a deletion marker with no content for a record the cloud held', async () => {
    await transactionRepository.save(transaction('t1'));
    await SyncService.syncNow();
    await transactionRepository.delete('t1');
    await SyncService.syncNow();
    const [doc] = docsIn('transactions');
    expect(doc).toMatchObject({ id: 't1', deleted: true });
    expect(doc.cipherPayload).toBeUndefined();
  });

  it('says nothing about a record that was saved and deleted before it ever uploaded', async () => {
    await transactionRepository.save(transaction('t1'));
    await transactionRepository.delete('t1');
    await SyncService.syncNow();
    expect(docsIn('transactions')).toEqual([]);
    expect(await waiting()).toBe(0);
  });

  it('uploads a rule as one record with its versions', async () => {
    const change = planCreate(
      { name: 'Rent', type: 'expense', subCategoryId: 'sub-rent', amount: 24000, repeats: 'monthly', dayOfMonth: 5, startDate: '2026-09-01' },
      { now: '2026-11-07T10:00:00.000Z', today: '2026-11-07', newId: () => crypto.randomUUID() },
    );
    await ruleRepository.commit(change);
    await SyncService.syncNow();
    const [doc] = docsIn('rules');
    const payload = await cryptoService.decrypt<{ group: { name: string }; versions: unknown[] }>(doc.cipherPayload!, doc.iv!);
    expect(payload.group.name).toBe('Rent');
    expect(payload.versions).toHaveLength(1);
  });

  it('uploads Master Data groups', async () => {
    await metadataRepository.save({
      id: 'g1', key: 'category', name: 'Housing', icon: 'house', color: '#123456', isSystem: false, archived: false, order: 1,
      createdAt: '2026-11-01', updatedAt: '2026-11-01', items: [],
    });
    await SyncService.syncNow();
    expect(docsIn('metadata')).toHaveLength(1);
  });

  it('drops the entry when the cloud already holds a newer change', async () => {
    await transactionRepository.save(transaction('t1'));
    cloud.docs.set('u1/transactions/t1', { id: 't1', changedAt: '2999-01-01T00:00:00.000Z', deleted: false, schemaVersion: 1, cipherPayload: 'theirs', iv: 'x' });
    await SyncService.syncNow();
    expect(docsIn('transactions')[0].cipherPayload).toBe('theirs');
    expect(await waiting()).toBe(0);
  });

  it('queues the records a device held before the outbox, once', async () => {
    await transactionRepository.save(transaction('t1'));
    await transactionRepository.save(transaction('t2'));
    await db.syncOutbox.clear();
    await db.syncState.clear();
    await SyncService.syncNow();
    expect(docsIn('transactions')).toHaveLength(2);
    cloud.docs.clear();
    await SyncService.syncNow();
    expect(docsIn('transactions')).toHaveLength(0); // not queued a second time
  });

  it('keeps its entries and reports offline, then uploads when the connection returns', async () => {
    await transactionRepository.save(transaction('t1'));
    cloud.fail = new CloudError('offline');
    await SyncService.syncNow();
    expect(SyncService.getStatus()).toMatchObject({ state: 'offline', waiting: 1 });
    cloud.fail = undefined;
    await SyncService.syncNow();
    expect(SyncService.getStatus()).toMatchObject({ state: 'synced', waiting: 0 });
    expect(docsIn('transactions')).toHaveLength(1);
  });

  /** Delays of the retry timers the service set (the database's own short timers are ignored). */
  const retryDelays = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.map((call) => Number(call[1])).filter((ms) => ms >= 1_000);

  it('reports a refusal and does not retry on its own', async () => {
    const timers = vi.spyOn(globalThis, 'setTimeout');
    await transactionRepository.save(transaction('t1'));
    cloud.fail = new CloudError('denied');
    await SyncService.syncNow();
    expect(SyncService.getStatus()).toMatchObject({ state: 'denied', waiting: 1 });
    expect(retryDelays(timers)).toEqual([]);
    expect((await db.syncOutbox.toArray())[0]).toMatchObject({ attempts: 1, lastError: 'denied' });
  });

  it('retries other failures later, and "Sync now" starts the wait again', async () => {
    const timers = vi.spyOn(globalThis, 'setTimeout');
    await transactionRepository.save(transaction('t1'));
    cloud.fail = new CloudError('failed');
    await SyncService.syncNow();
    expect(SyncService.getStatus().state).toBe('error');
    await SyncService.syncNow(); // "Sync now" starts the count again
    expect(retryDelays(timers)).toEqual([2_000, 2_000]);
  });

  it('doubles the wait while the failures go on', async () => {
    const timers = vi.spyOn(globalThis, 'setTimeout');
    await transactionRepository.save(transaction('t1'));
    cloud.fail = new CloudError('failed');
    await SyncService.syncNow();
    // A scheduled retry runs the same pass again; trigger the next one the way the timer would.
    (SyncService as unknown as { failures: number }).failures = 3;
    (SyncService as unknown as { fail: (s: string) => void }).fail('error');
    expect(retryDelays(timers)).toEqual([2_000, 16_000]);
  });

  it('waits when nobody is signed in, and for the right account', async () => {
    await transactionRepository.save(transaction('t1'));
    cloud.uid = null;
    await SyncService.syncNow();
    expect(SyncService.getStatus()).toMatchObject({ state: 'signedOut', waiting: 1 });

    await db.authConfig.put({ id: 'default', kdf: 'PBKDF2-SHA256', iterations: 1, salt: 's', verificationHash: 'h', uid: 'someone-else' });
    cloud.uid = 'u1';
    await SyncService.syncNow();
    expect(SyncService.getStatus().state).toBe('wrongAccount');
    expect(docsIn('transactions')).toEqual([]);
  });
});

// What another device uploaded: the same documents SyncService writes, put straight into the cloud.
async function uploadedElsewhere(collection: CloudCollection, id: string, record: unknown, changedAt: string): Promise<void> {
  const { cipherPayload, iv } = await cryptoService.encrypt(record);
  await store.putDocument('u1', collection, { id, changedAt, deleted: false, schemaVersion: 1, cipherPayload, iv });
}
const deletedElsewhere = (collection: CloudCollection, id: string, changedAt: string) =>
  store.putDocument('u1', collection, { id, changedAt, deleted: true, schemaVersion: 1 });

describe('pulling', () => {
  it('brings in what another device uploaded, without queueing it for upload', async () => {
    const heard = vi.fn();
    const stop = SyncService.onRemoteChange(heard);
    await uploadedElsewhere('transactions', 't9', transaction('t9', 'From the tablet'), '2026-11-05T10:00:00.000Z');
    await SyncService.syncNow();
    stop();

    expect((await transactionRepository.getById('t9'))?.title).toBe('From the tablet');
    expect(await waiting()).toBe(0);
    expect(heard).toHaveBeenCalledWith(1);
    expect(cloud.puts).toBe(1); // only the test's own upload
  });

  it('does not take its own upload back as news', async () => {
    const heard = vi.fn();
    const stop = SyncService.onRemoteChange(heard);
    await transactionRepository.save(transaction('t1'));
    await SyncService.syncNow();
    await SyncService.syncNow();
    stop();
    expect(heard).not.toHaveBeenCalled();
  });

  it('asks only for what is newer than the last pull', async () => {
    await uploadedElsewhere('transactions', 't9', transaction('t9'), '2026-11-05T10:00:00.000Z');
    await SyncService.syncNow();
    cloud.listed = [];
    await SyncService.syncNow();
    expect(cloud.listed).toEqual([undefined, undefined, '000001']); // Master Data, rules, transactions
  });

  it('keeps this device’s change when it is the later one', async () => {
    await transactionRepository.save({ ...transaction('t1', 'Mine'), updatedAt: '2026-11-06T00:00:00.000Z' });
    await uploadedElsewhere('transactions', 't1', transaction('t1', 'Theirs'), '2000-01-01T00:00:00.000Z');
    await SyncService.syncNow();
    expect((await transactionRepository.getById('t1'))?.title).toBe('Mine');
  });

  it('takes the other device’s change when it is the later one, and drops the upload it replaces', async () => {
    await transactionRepository.save(transaction('t1', 'Mine'));
    await uploadedElsewhere('transactions', 't1', transaction('t1', 'Theirs'), '2999-01-01T00:00:00.000Z');
    expect(await waiting()).toBe(1); // this device's change is still waiting to upload
    // Pull before the waiting upload runs: the cloud's change is the later one.
    await (SyncService as unknown as { pull: (c: CloudStore, u: string) => Promise<number> }).pull(store, 'u1');
    expect((await transactionRepository.getById('t1'))?.title).toBe('Theirs');
    expect(await waiting()).toBe(0);
  });

  it('removes a record another device deleted, but not when this device changed it since', async () => {
    await transactionRepository.save({ ...transaction('t1'), updatedAt: '2026-11-01T00:00:00.000Z' });
    await SyncService.syncNow();
    await deletedElsewhere('transactions', 't1', '2999-01-01T00:00:00.000Z');
    await SyncService.syncNow();
    expect(await transactionRepository.getById('t1')).toBeUndefined();

    await transactionRepository.save(transaction('t2', 'Kept'));
    await SyncService.syncNow();
    await deletedElsewhere('transactions', 't2', '2000-01-01T00:00:00.000Z');
    await SyncService.syncNow();
    expect((await transactionRepository.getById('t2'))?.title).toBe('Kept');
  });

  it('brings in a rule with all its versions, and Master Data', async () => {
    const change = planCreate(
      { name: 'Rent', type: 'expense', subCategoryId: 'sub-rent', amount: 24000, repeats: 'monthly', dayOfMonth: 5, startDate: '2026-09-01' },
      { now: '2026-11-07T10:00:00.000Z', today: '2026-11-07', newId: () => crypto.randomUUID() },
    );
    const group = change.group!;
    await uploadedElsewhere('rules', group.id, { group, versions: change.versions }, '2026-11-07T10:00:00.000Z');
    await uploadedElsewhere('metadata', 'm1', { id: 'm1', key: 'category', name: 'Pets', items: [], updatedAt: '2026-11-07T10:00:00.000Z' }, '2026-11-07T10:00:00.000Z');
    await SyncService.syncNow();
    expect((await ruleRepository.getGroup(group.id))?.name).toBe('Rent');
    expect((await ruleRepository.getVersions(group.id)).length).toBe(change.versions!.length);
    expect((await metadataRepository.getById('m1'))?.name).toBe('Pets');
  });

  it('reports a cloud that cannot be reached, and keeps what it has', async () => {
    cloud.fail = new CloudError('offline');
    await SyncService.syncNow();
    expect(SyncService.getStatus().state).toBe('offline');
  });
});

describe('opening a device with nothing on it', () => {
  it('downloads the account’s data before anything is created', async () => {
    await uploadedElsewhere('metadata', 'm1', { id: 'm1', key: 'category', name: 'Pets', items: [], updatedAt: '2026-11-07T10:00:00.000Z' }, '2026-11-07T10:00:00.000Z');
    expect(await SyncService.prepare()).toBe('ready');
    expect((await metadataRepository.getAll()).map((g) => g.name)).toEqual(['Pets']);
    expect(await waiting()).toBe(0);
    expect((await db.syncState.get('default'))?.queuedExisting).toBe(true);
  });

  it('waits for the connection rather than seeding over the account’s data', async () => {
    cloud.fail = new CloudError('offline');
    expect(await SyncService.prepare()).toBe('offline');
    cloud.fail = new CloudError('failed');
    expect(await SyncService.prepare()).toBe('failed');
    expect(await metadataRepository.getAll()).toEqual([]);
  });

  it('carries on when the cloud refuses access, as a first device', async () => {
    cloud.fail = new CloudError('denied');
    expect(await SyncService.prepare()).toBe('ready');
  });

  it('goes straight in on a device that already holds data', async () => {
    await transactionRepository.save(transaction('t1'));
    expect(await SyncService.prepare()).toBe('ready');
    expect(cloud.listed).toEqual([]);
  });
});
