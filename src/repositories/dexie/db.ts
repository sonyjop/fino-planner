import Dexie, { type Table } from 'dexie';
import { APP_SLUG } from '../../config/app';
import type { KeyProfile } from '../../models/KeyProfile';
import type { MetadataGroup } from '../../models/MetadataGroup';
import type {
  StoredFiscalYearSummaryRecord,
  StoredRuleGroupRecord,
  StoredRuleVersionRecord,
  StoredTransactionRecord,
} from './StoredRecords';

/** What the outbox queues: a pointer to a record, not its content (architecture.md §5, §10). */
export type OutboxEntityType = 'transaction' | 'rule' | 'metadata';

/** One waiting upload. A record has at most one: a newer write replaces the entry for it. */
export interface SyncOutboxEntry {
  localSeq?: number;
  entityType: OutboxEntityType;
  entityId: string;
  op: 'upsert' | 'delete';
  /** When the change was made, on this device's clock — the cloud copy's `changedAt`. */
  createdAt: string;
  attempts: number;
  lastError?: string;
}

/** Whether this device has queued the records it held before the outbox existed. */
export interface SyncStateRecord {
  id: 'default';
  queuedExisting: boolean;
  lastSyncedAt?: string;
  /** Per cloud collection: the newest `syncedAt` already pulled (F3). */
  pulledUntil?: Partial<Record<'transactions' | 'rules' | 'metadata', string>>;
  /** Whether this device has downloaded the account's data at least once. */
  firstPullDone?: boolean;
}

/**
 * When each record last changed, on the clock of the device that changed it — what an incoming
 * cloud change is compared with (latest change wins). Written with every local change and every
 * applied cloud change; a deletion keeps its entry so an older upload can't bring the record back.
 */
export interface SyncMetaRecord {
  entityType: OutboxEntityType;
  entityId: string;
  changedAt: string;
  deleted: boolean;
}

export interface MonthCacheMetaRecord {
  monthKey: string;
  lastAccessedAt: string;
}

export interface AuthConfigRecord extends KeyProfile {
  id: 'default';
  /** The Google (or other) account this device is linked to; a record without one is from before F1b. */
  uid: string;
}

class FinoPlannerDB extends Dexie {
  transactions!: Table<StoredTransactionRecord, string>;
  ruleGroups!: Table<StoredRuleGroupRecord, string>;
  ruleVersions!: Table<StoredRuleVersionRecord, string>;
  metadataGroups!: Table<MetadataGroup, string>;
  syncOutbox!: Table<SyncOutboxEntry, number>;
  syncState!: Table<SyncStateRecord, string>;
  syncMeta!: Table<SyncMetaRecord, [string, string]>;
  monthCacheMeta!: Table<MonthCacheMetaRecord, string>;
  authConfig!: Table<AuthConfigRecord, string>;
  fySummaries!: Table<StoredFiscalYearSummaryRecord, number>;

  constructor() {
    super(APP_SLUG);
    this.version(1).stores({
      transactions: 'id, monthKey, year, ruleId, ruleGroupId, categoryId, statusKind, updatedAt',
      rules: 'id, ruleGroupId, status, categoryId, effectiveFrom, updatedAt',
      metadataGroups: 'id, key, updatedAt',
      syncOutbox: '++localSeq, entityType, entityId, op, createdAt',
      monthCacheMeta: 'monthKey, lastAccessedAt',
      authConfig: 'id',
    });
    // Additive only — derived, event-maintained FY summary documents (architecture.md §7).
    this.version(2).stores({
      fySummaries: 'fyStartYear, updatedAt',
    });
    // Leaf-only Master Data (architecture.md §2.2): records index the sub-category, not the
    // category. Index change only — the app starts from a clean database, no data migration.
    this.version(3).stores({
      transactions: 'id, monthKey, year, ruleId, ruleGroupId, subCategoryId, statusKind, updatedAt',
      rules: 'id, ruleGroupId, status, subCategoryId, effectiveFrom, updatedAt',
    });
    // Rule occurrences are claimed by identity (lineage + scheduled month), wherever the
    // completed row's date now sits (architecture.md §2.5). Index addition only.
    this.version(4).stores({
      transactions: 'id, monthKey, year, ruleId, ruleGroupId, occurrenceMonthKey, subCategoryId, statusKind, updatedAt',
    });
    // A rule becomes a group plus versions (architecture.md §2.4). The old `rules` table is
    // dropped — the app starts from a clean database, so there is no data upgrade.
    this.version(5).stores({
      rules: null,
      ruleGroups: 'id, status, updatedAt',
      ruleVersions: 'id, ruleGroupId, [ruleGroupId+version], state, startDate',
    });
    // The outbox is a list of pointers, one per record (architecture.md §5), and the device
    // remembers whether it has queued what it already held. The outbox was never written
    // before this version, so redefining its indexes loses nothing.
    this.version(6).stores({
      syncOutbox: '++localSeq, [entityType+entityId], createdAt',
      syncState: 'id',
    });
    // The time of each record's latest change, for merging what another device uploaded (F3).
    this.version(7).stores({
      syncMeta: '[entityType+entityId]',
    });
  }
}

export const db = new FinoPlannerDB();
