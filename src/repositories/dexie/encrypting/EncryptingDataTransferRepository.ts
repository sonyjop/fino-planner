import type { DataSnapshot } from '../../../models/DataExport';
import type { DataTransferRepository } from '../../interfaces/DataTransferRepository';
import type { MetadataRepository } from '../../interfaces/MetadataRepository';
import type { RuleRepository } from '../../interfaces/RuleRepository';
import type { TransactionRepository } from '../../interfaces/TransactionRepository';
import { db } from '../db';
import { queueChange } from '../outbox';
import type { EncryptingRuleRepository } from './EncryptingRuleRepository';
import type { EncryptingTransactionRepository } from './EncryptingTransactionRepository';

/**
 * Reads through the domain repositories (so everything comes back decrypted) and writes below
 * them, with the same encoding the repositories use, so one database transaction covers every
 * table. Every record is encrypted before that transaction opens: the browser closes an
 * IndexedDB transaction that waits on Web Crypto.
 */
export class EncryptingDataTransferRepository implements DataTransferRepository {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly rules: RuleRepository,
    private readonly metadata: MetadataRepository,
    private readonly transactionEncoder: EncryptingTransactionRepository,
    private readonly ruleEncoder: EncryptingRuleRepository,
  ) {}

  async readAll(): Promise<DataSnapshot> {
    const [metadataGroups, ruleGroups, ruleVersions, transactions] = await Promise.all([
      this.metadata.getAll(),
      this.rules.getGroups(),
      this.rules.getAllVersions(),
      this.transactions.getByMonthRange('0000-01', '9999-12'),
    ]);
    return { metadataGroups, ruleGroups, ruleVersions, transactions };
  }

  async replaceAll(snapshot: DataSnapshot): Promise<void> {
    const [transactions, ruleGroups, ruleVersions] = await Promise.all([
      Promise.all(snapshot.transactions.map((tx) => this.transactionEncoder.encode(tx))),
      Promise.all(snapshot.ruleGroups.map((g) => this.ruleEncoder.groupToStored(g))),
      Promise.all(snapshot.ruleVersions.map((v) => this.ruleEncoder.versionToStored(v))),
    ]);
    await db.transaction('rw', [db.transactions, db.ruleGroups, db.ruleVersions, db.metadataGroups, db.fySummaries, db.syncOutbox, db.syncMeta], async () => {
      const before = {
        transaction: new Set((await db.transactions.toCollection().primaryKeys()) as string[]),
        rule: new Set((await db.ruleGroups.toCollection().primaryKeys()) as string[]),
        metadata: new Set((await db.metadataGroups.toCollection().primaryKeys()) as string[]),
      };
      await Promise.all([db.transactions.clear(), db.ruleGroups.clear(), db.ruleVersions.clear(), db.metadataGroups.clear(), db.fySummaries.clear()]);
      await db.transactions.bulkAdd(transactions);
      await db.ruleGroups.bulkAdd(ruleGroups);
      await db.ruleVersions.bulkAdd(ruleVersions);
      await db.metadataGroups.bulkAdd(snapshot.metadataGroups);

      // The cloud copy follows: everything imported uploads, and what is gone gets a deletion marker.
      const after = {
        transaction: snapshot.transactions.map((t) => t.id),
        rule: snapshot.ruleGroups.map((g) => g.id),
        metadata: snapshot.metadataGroups.map((g) => g.id),
      };
      for (const type of ['transaction', 'rule', 'metadata'] as const) {
        for (const id of after[type]) await queueChange(type, id, 'upsert');
        const kept = new Set(after[type]);
        for (const id of before[type]) if (!kept.has(id)) await queueChange(type, id, 'delete');
      }
    });
  }
}
