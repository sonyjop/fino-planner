import type { MetadataGroup } from '../../../models/MetadataGroup';
import type { RuleGroup, RuleVersion } from '../../../models/RecurringRule';
import type { Transaction } from '../../../models/Transaction';
import { db, type OutboxEntityType } from '../db';
import type { StoredRuleGroupRecord, StoredRuleVersionRecord, StoredTransactionRecord } from '../StoredRecords';
import type { EncryptingRuleRepository } from './EncryptingRuleRepository';
import type { EncryptingTransactionRepository } from './EncryptingTransactionRepository';

/** One change downloaded from the cloud, already decrypted. A deletion has no payload. */
export interface IncomingChange {
  entityType: OutboxEntityType;
  id: string;
  changedAt: string;
  deleted: boolean;
  /** A Transaction, a `{group, versions}` rule, or a MetadataGroup, by `entityType`. */
  payload?: unknown;
}

export interface MergeOutcome {
  /** Records that changed on this device because the cloud's change was the later one. */
  applied: number;
}

interface Encoded {
  transaction?: StoredTransactionRecord;
  group?: StoredRuleGroupRecord;
  versions?: StoredRuleVersionRecord[];
  metadata?: MetadataGroup;
}

/**
 * Applies changes from the cloud below the domain repositories, in one database transaction,
 * without queueing them for upload (they came from the cloud). The later change wins: a
 * change applies only if it is newer than the record's last change on this device, which
 * also discards any upload still waiting for that record. Everything is encrypted before the
 * transaction opens — the browser closes an IndexedDB transaction that waits on Web Crypto.
 */
export class EncryptingCloudMergeRepository {
  constructor(
    private readonly transactionEncoder: EncryptingTransactionRepository,
    private readonly ruleEncoder: EncryptingRuleRepository,
  ) {}

  private async encode(change: IncomingChange): Promise<Encoded> {
    if (change.deleted) return {};
    if (change.entityType === 'transaction') return { transaction: await this.transactionEncoder.encode(change.payload as Transaction) };
    if (change.entityType === 'metadata') return { metadata: change.payload as MetadataGroup };
    const { group, versions } = change.payload as { group: RuleGroup; versions: RuleVersion[] };
    return {
      group: await this.ruleEncoder.groupToStored(group),
      versions: await Promise.all(versions.map((v) => this.ruleEncoder.versionToStored(v))),
    };
  }

  async apply(changes: IncomingChange[]): Promise<MergeOutcome> {
    const encoded = await Promise.all(changes.map((c) => this.encode(c)));
    let applied = 0;
    await db.transaction(
      'rw',
      [db.transactions, db.ruleGroups, db.ruleVersions, db.metadataGroups, db.fySummaries, db.syncOutbox, db.syncMeta],
      async () => {
        let touchedMoney = false;
        for (const [index, change] of changes.entries()) {
          const { entityType, id } = change;
          const existing =
            entityType === 'transaction' ? await db.transactions.get(id)
            : entityType === 'rule' ? await db.ruleGroups.get(id)
            : await db.metadataGroups.get(id);
          const meta = await db.syncMeta.get([entityType, id]);
          const mine = meta?.changedAt ?? existing?.updatedAt ?? '';
          if (change.changedAt <= mine) continue; // this device's change is the later one (or the same)

          // The cloud's change is later than anything here, including an upload still waiting.
          await db.syncOutbox.where('[entityType+entityId]').equals([entityType, id]).delete();
          const parts = encoded[index];
          if (change.deleted) {
            if (existing) applied += 1;
            if (entityType === 'transaction') await db.transactions.delete(id);
            else if (entityType === 'metadata') await db.metadataGroups.delete(id);
            else {
              await db.ruleVersions.where('ruleGroupId').equals(id).delete();
              await db.ruleGroups.delete(id);
            }
          } else {
            applied += 1;
            if (parts.transaction) await db.transactions.put(parts.transaction);
            if (parts.metadata) await db.metadataGroups.put(parts.metadata);
            if (parts.group) {
              await db.ruleVersions.where('ruleGroupId').equals(id).delete();
              await db.ruleGroups.put(parts.group);
              await db.ruleVersions.bulkPut(parts.versions ?? []);
            }
          }
          if (entityType !== 'metadata') touchedMoney = true;
          await db.syncMeta.put({ entityType, entityId: id, changedAt: change.changedAt, deleted: change.deleted });
        }
        // Stored year summaries are derived from transactions and rules; they are rebuilt on demand.
        if (touchedMoney) await db.fySummaries.clear();
      },
    );
    return { applied };
  }
}
