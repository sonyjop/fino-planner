import Dexie from 'dexie';
import { RuleConflictError } from '../interfaces/RuleRepository';
import { db } from './db';
import { queueChange } from './outbox';
import type { StoredRuleGroupRecord, StoredRuleVersionRecord, StoredTransactionRecord } from './StoredRecords';

/** A change set whose records are already encrypted — see EncryptingRuleRepository.commit. */
export interface StoredRuleChangeSet {
  expectedRevision?: number;
  group?: StoredRuleGroupRecord;
  versions?: StoredRuleVersionRecord[];
  deleteGroupId?: string;
  transactions?: StoredTransactionRecord[];
}

/**
 * Raw access to the encrypted-at-rest records — no encryption logic here. Wrapped by
 * EncryptingRuleRepository, which is what services use.
 */
export class DexieRuleRepository {
  async getGroups(): Promise<StoredRuleGroupRecord[]> {
    return db.ruleGroups.toArray();
  }

  async getGroup(id: string): Promise<StoredRuleGroupRecord | undefined> {
    return db.ruleGroups.get(id);
  }

  async getVersions(ruleGroupId: string): Promise<StoredRuleVersionRecord[]> {
    return db.ruleVersions
      .where('[ruleGroupId+version]')
      .between([ruleGroupId, Dexie.minKey], [ruleGroupId, Dexie.maxKey])
      .toArray();
  }

  async getAllVersions(): Promise<StoredRuleVersionRecord[]> {
    return db.ruleVersions.toArray();
  }

  async getVersion(id: string): Promise<StoredRuleVersionRecord | undefined> {
    return db.ruleVersions.get(id);
  }

  /**
   * One read-write transaction: the revision check and every write succeed together or not at
   * all. IndexedDB runs overlapping read-write transactions on these stores one after another
   * (across tabs too), so a second save planned from the same revision sees the first one's
   * bump and is refused.
   */
  async commit(change: StoredRuleChangeSet): Promise<void> {
    const groupId = change.group?.id ?? change.deleteGroupId;
    if (!groupId) throw new Error('A rule change set names no group');
    await db.transaction('rw', db.ruleGroups, db.ruleVersions, db.transactions, db.syncOutbox, db.syncMeta, async () => {
      const current = await db.ruleGroups.get(groupId);
      const expected = change.expectedRevision;
      if (expected === undefined ? current !== undefined : current?.revision !== expected) {
        throw new RuleConflictError();
      }
      if (change.deleteGroupId) {
        await db.ruleVersions.where('ruleGroupId').equals(change.deleteGroupId).delete();
        await db.ruleGroups.delete(change.deleteGroupId);
        await queueChange('rule', change.deleteGroupId, 'delete');
        return;
      }
      if (change.group) await db.ruleGroups.put(change.group);
      if (change.versions?.length) await db.ruleVersions.bulkPut(change.versions);
      if (change.transactions?.length) await db.transactions.bulkPut(change.transactions);
      // The rule uploads as one record with all its versions, and each month it recorded on its own.
      if (change.group) await queueChange('rule', change.group.id, 'upsert');
      for (const tx of change.transactions ?? []) await queueChange('transaction', tx.id, 'upsert');
    });
  }
}
