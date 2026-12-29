import { liveQuery } from 'dexie';
import type { MetadataGroup } from '../models/MetadataGroup';
import { db, type OutboxEntityType, type SyncOutboxEntry } from '../repositories/dexie/db';
import { queueChange } from '../repositories/dexie/outbox';
import { cloudMergeRepository, metadataRepository, ruleRepository, transactionRepository } from '../repositories';
import type { IncomingChange } from '../repositories/dexie/encrypting/EncryptingCloudMergeRepository';
import { CLOUD_SCHEMA_VERSION, CloudError, getCloudStore, type CloudCollection, type CloudDocument, type CloudStore } from './cloud';
import { cryptoService } from './CryptoService';
import { getIdentity } from './identity';

/**
 * Cloud backup (architecture.md §5, §10): uploads what the outbox points at, as each record
 * stands now, encrypted with the session key. It runs only while the app is unlocked — which is
 * the only time the app is in use, since locking reloads the page — so a change made just before
 * the lock uploads at the next unlock. Saving never waits for it.
 */

export type SyncState =
  /** Nothing waiting. */
  | 'synced'
  | 'syncing'
  /** Something went wrong that retrying may fix; the next attempt is scheduled. */
  | 'error'
  | 'offline'
  /** The cloud turned the upload away, as when its rules aren't published. */
  | 'denied'
  | 'signedOut'
  /** Signed in to an account other than the one this device is linked to. */
  | 'wrongAccount';

/** What opening the app finds out about the account's data (see `prepare`). */
export type PrepareResult = 'ready' | 'offline' | 'failed';

export interface SyncStatus {
  state: SyncState;
  /** Changes not yet uploaded. */
  waiting: number;
  lastSyncedAt?: string;
}

const COLLECTION: Record<OutboxEntityType, CloudCollection> = {
  transaction: 'transactions',
  rule: 'rules',
  metadata: 'metadata',
};

const COLLECTIONS: { collection: CloudCollection; entityType: OutboxEntityType }[] = [
  // Master Data first: a transaction refers to its sub-category.
  { collection: 'metadata', entityType: 'metadata' },
  { collection: 'rules', entityType: 'rule' },
  { collection: 'transactions', entityType: 'transaction' },
];

const DEBOUNCE_MS = 400;
/** Firestore's lite SDK has no live listeners, so another device's changes are looked for this often. */
const POLL_MS = 60_000;
const BACKOFF_START_MS = 2_000;
const BACKOFF_MAX_MS = 300_000;

/** The cloud document for an entry: the record as it is now, whole and encrypted, or a deletion marker. */
async function buildDocument(entry: SyncOutboxEntry): Promise<CloudDocument> {
  const marker: CloudDocument = {
    id: entry.entityId,
    changedAt: entry.createdAt,
    deleted: true,
    schemaVersion: CLOUD_SCHEMA_VERSION,
  };
  if (entry.op === 'delete') return marker;

  let record: unknown;
  if (entry.entityType === 'transaction') {
    record = await transactionRepository.getById(entry.entityId);
  } else if (entry.entityType === 'rule') {
    const group = await ruleRepository.getGroup(entry.entityId);
    record = group && { group, versions: await ruleRepository.getVersions(entry.entityId) };
  } else {
    record = (await metadataRepository.getById(entry.entityId)) satisfies MetadataGroup | undefined;
  }
  // Changed, then removed before it uploaded: the removal is what the cloud should hear.
  if (!record) return marker;

  const { cipherPayload, iv } = await cryptoService.encrypt(record);
  return { id: entry.entityId, changedAt: entry.createdAt, deleted: false, schemaVersion: CLOUD_SCHEMA_VERSION, cipherPayload, iv };
}

/** Queues every record the device already held, once, for a device that predates the outbox. */
async function queueExistingRecords(): Promise<void> {
  if ((await db.syncState.get('default'))?.queuedExisting) return;
  await db.transaction('rw', [db.transactions, db.ruleGroups, db.metadataGroups, db.syncOutbox, db.syncMeta, db.syncState], async () => {
    const waiting = new Set((await db.syncOutbox.toArray()).map((e) => `${e.entityType}:${e.entityId}`));
    const tables = [
      ['transaction', db.transactions],
      ['rule', db.ruleGroups],
      ['metadata', db.metadataGroups],
    ] as const;
    for (const [type, table] of tables) {
      // Each is stamped with when it last changed, not now, so a change made on another device
      // since then wins when the two are merged.
      for (const row of (await table.toArray()) as { id: string; updatedAt: string }[]) {
        if (!waiting.has(`${type}:${row.id}`)) await queueChange(type, row.id, 'upsert', row.updatedAt);
      }
    }
    await db.syncState.put({ ...(await db.syncState.get('default')), id: 'default', queuedExisting: true });
  });
}

class SyncEngine {
  private status: SyncStatus = { state: 'synced', waiting: 0 };
  private listeners = new Set<() => void>();
  private running = false;
  private rerun = false;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stops: (() => void)[] = [];
  private remoteListeners = new Set<(applied: number) => void>();

  getStatus = (): SyncStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Called after a pull changed records on this device, with how many. */
  onRemoteChange = (listener: (applied: number) => void): (() => void) => {
    this.remoteListeners.add(listener);
    return () => this.remoteListeners.delete(listener);
  };

  private set(change: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...change };
    for (const listener of [...this.listeners]) listener();
  }

  /** Starts watching the outbox, the connection and the screen. Call once the app is unlocked. */
  start(): void {
    if (this.stops.length) return;
    const wake = () => this.schedule(0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') wake();
    };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', onVisible);
    // A new entry means a change was just saved: upload soon, once a burst of edits has settled.
    // (A failed attempt updates its entry instead, so it never triggers this.)
    const onQueued = () => {
      this.schedule(DEBOUNCE_MS);
    };
    db.syncOutbox.hook('creating', onQueued);
    const watching = liveQuery(() => db.syncOutbox.count()).subscribe({
      next: (waiting) => this.set({ waiting }),
      error: () => undefined,
    });
    this.stops = [
      () => window.removeEventListener('online', wake),
      () => document.removeEventListener('visibilitychange', onVisible),
      () => db.syncOutbox.hook('creating').unsubscribe(onQueued),
      () => watching.unsubscribe(),
    ];
    void db.syncState.get('default').then((state) => this.set({ lastSyncedAt: state?.lastSyncedAt }));
    this.schedule(0);
  }

  stop(): void {
    for (const stop of this.stops) stop();
    this.stops = [];
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), ms);
  }

  /** "Sync now": try straight away, whatever the earlier failures. */
  async syncNow(): Promise<void> {
    this.failures = 0;
    await this.run();
  }

  /** "Sign in again" when the session is gone or belongs to another account. */
  async signIn(): Promise<void> {
    await (await getIdentity()).signIn('google');
    await this.syncNow();
  }

  private async run(): Promise<void> {
    if (!cryptoService.isUnlocked) return;
    if (this.running) {
      this.rerun = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.rerun = false;
        await this.pass();
      } while (this.rerun);
    } catch {
      // A failure we didn't classify: show it and try again later rather than leave the loop dead.
      this.fail('error');
    } finally {
      this.running = false;
    }
  }

  private fail(state: SyncState, retry = true): void {
    this.set({ state });
    if (!retry) return;
    this.failures += 1;
    this.schedule(Math.min(BACKOFF_START_MS * 2 ** (this.failures - 1), BACKOFF_MAX_MS));
  }

  private async pass(): Promise<void> {
    await queueExistingRecords();
    const waiting = await db.syncOutbox.count();

    const cloud = await getCloudStore();
    const uid = await cloud.currentUid();
    if (!uid) return this.set({ state: 'signedOut', waiting });
    const linked = (await db.authConfig.get('default'))?.uid;
    if (linked && linked !== uid) return this.set({ state: 'wrongAccount', waiting });

    this.set({ state: waiting > 0 ? 'syncing' : this.status.state, waiting });
    for (;;) {
      const entry = await db.syncOutbox.orderBy('localSeq').first();
      if (!entry) break;
      try {
        await cloud.putDocument(uid, COLLECTION[entry.entityType], await buildDocument(entry));
        // Deletes this version of the entry only: a newer change to the record has its own.
        await db.syncOutbox.delete(entry.localSeq!);
      } catch (error) {
        if (!cryptoService.isUnlocked) return; // locked mid-upload: the next unlock continues
        const code = error instanceof CloudError ? error.code : 'failed';
        await db.syncOutbox.update(entry.localSeq!, { attempts: entry.attempts + 1, lastError: code });
        this.set({ waiting: await db.syncOutbox.count() });
        if (code === 'offline') return this.fail('offline');
        if (code === 'denied') return this.fail('denied', false);
        return this.fail('error');
      }
    }

    try {
      const applied = await this.pull(cloud, uid);
      if (applied > 0) for (const listener of [...this.remoteListeners]) listener(applied);
    } catch (error) {
      if (!cryptoService.isUnlocked) return;
      const code = error instanceof CloudError ? error.code : 'failed';
      if (code === 'offline') return this.fail('offline');
      if (code === 'denied') return this.fail('denied', false);
      return this.fail('error');
    }
    return this.finish();
  }

  /**
   * Downloads what other devices stored since this one last looked and merges it in: the later
   * change to a record wins (see EncryptingCloudMergeRepository). Returns how many records changed here.
   * Throws CloudError.
   */
  private async pull(cloud: CloudStore, uid: string): Promise<number> {
    let applied = 0;
    for (const { collection, entityType } of COLLECTIONS) {
      const cursor = (await db.syncState.get('default'))?.pulledUntil?.[collection];
      const documents = await cloud.listChanges(uid, collection, cursor);
      if (documents.length === 0) continue;
      const changes: IncomingChange[] = [];
      for (const doc of documents) {
        if (doc.deleted) {
          changes.push({ entityType, id: doc.id, changedAt: doc.changedAt, deleted: true });
        } else if (doc.cipherPayload && doc.iv) {
          try {
            changes.push({ entityType, id: doc.id, changedAt: doc.changedAt, deleted: false, payload: await cryptoService.decrypt(doc.cipherPayload, doc.iv) });
          } catch {
            // A document this key can't read (damaged, or from a different passphrase) is left out, not fatal.
          }
        }
      }
      applied += (await cloudMergeRepository.apply(changes)).applied;
      const newest = documents.reduce((latest, doc) => ((doc.syncedAt ?? '') > latest ? doc.syncedAt! : latest), cursor ?? '');
      const state = await db.syncState.get('default');
      await db.syncState.put({
        queuedExisting: false,
        ...state,
        id: 'default',
        pulledUntil: { ...state?.pulledUntil, [collection]: newest || undefined },
      });
    }
    const state = await db.syncState.get('default');
    if (!state?.firstPullDone) await db.syncState.put({ queuedExisting: false, ...state, id: 'default', firstPullDone: true });
    return applied;
  }

  /**
   * Opening the app: a device that holds nothing yet (a new phone, cleared site data) downloads
   * the account's data before the app shows anything, so Master Data isn't seeded over it. A
   * device that already holds data goes straight in and catches up in the background.
   */
  async prepare(): Promise<PrepareResult> {
    if (!cryptoService.isUnlocked) return 'ready';
    const state = await db.syncState.get('default');
    if (state?.firstPullDone) return 'ready';
    const held = await Promise.all([db.metadataGroups.count(), db.transactions.count(), db.ruleGroups.count()]);
    if (held.some((n) => n > 0)) return 'ready';

    try {
      const cloud = await getCloudStore();
      const uid = await cloud.currentUid();
      if (!uid) return 'ready';
      const linked = (await db.authConfig.get('default'))?.uid;
      if (linked && linked !== uid) return 'ready';
      // What arrives is the account's own data, already in the cloud: it must not be uploaded again.
      await db.syncState.put({ ...state, id: 'default', queuedExisting: true });
      await this.pull(cloud, uid);
      return 'ready';
    } catch (error) {
      const code = error instanceof CloudError ? error.code : 'failed';
      // Refused access (rules not published) is not something waiting fixes: carry on as a first device.
      if (code === 'denied') return 'ready';
      return code === 'offline' ? 'offline' : 'failed';
    }
  }

  private async finish(): Promise<void> {
    this.failures = 0;
    const lastSyncedAt = new Date().toISOString();
    const state = await db.syncState.get('default');
    await db.syncState.put({ queuedExisting: true, ...state, id: 'default', lastSyncedAt });
    this.set({ state: 'synced', waiting: await db.syncOutbox.count(), lastSyncedAt });
    this.schedule(POLL_MS); // look for other devices' changes again

  }
}

export const SyncService = new SyncEngine();
