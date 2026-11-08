import type { RuleChangeSet, RuleGroup, RuleVersion } from '../../../models/RecurringRule';
import type { Transaction } from '../../../models/Transaction';
import type { CryptoService } from '../../../services/CryptoService';
import type { RuleRepository } from '../../interfaces/RuleRepository';
import type { DexieRuleRepository } from '../DexieRuleRepository';
import type { StoredRuleGroupRecord, StoredRuleVersionRecord, StoredTransactionRecord } from '../StoredRecords';

/** The fields that get encrypted into `cipherPayload` — everything not needed clear (architecture.md §8.1). */
type EncryptedGroupFields = Pick<RuleGroup, 'name' | 'type' | 'createdAt'>;
type EncryptedVersionFields = Pick<RuleVersion, 'amount' | 'instrumentId' | 'repeats' | 'dayOfMonth' | 'monthOfYear' | 'createdAt'>;

/**
 * Implements the domain RuleRepository by wrapping the raw Dexie layer with
 * encrypt-before-write / decrypt-after-read (architecture.md §8.3). `commit` encrypts every
 * record before the database transaction opens: the browser closes an IndexedDB transaction
 * that waits on Web Crypto.
 */
export class EncryptingRuleRepository implements RuleRepository {
  constructor(
    private readonly raw: DexieRuleRepository,
    private readonly crypto: CryptoService,
    /** How a rule's months are encrypted — the transaction repository's own encoding. */
    private readonly encodeTransaction: (tx: Transaction) => Promise<StoredTransactionRecord>,
  ) {}

  async getGroups(): Promise<RuleGroup[]> {
    return Promise.all((await this.raw.getGroups()).map((r) => this.groupToDomain(r)));
  }

  async getGroup(id: string): Promise<RuleGroup | undefined> {
    const record = await this.raw.getGroup(id);
    return record ? this.groupToDomain(record) : undefined;
  }

  async getVersions(ruleGroupId: string): Promise<RuleVersion[]> {
    return Promise.all((await this.raw.getVersions(ruleGroupId)).map((r) => this.versionToDomain(r)));
  }

  async getAllVersions(): Promise<RuleVersion[]> {
    return Promise.all((await this.raw.getAllVersions()).map((r) => this.versionToDomain(r)));
  }

  async getVersion(id: string): Promise<RuleVersion | undefined> {
    const record = await this.raw.getVersion(id);
    return record ? this.versionToDomain(record) : undefined;
  }

  async commit(change: RuleChangeSet): Promise<void> {
    const [group, versions, transactions] = await Promise.all([
      change.group ? this.groupToStored(change.group) : undefined,
      Promise.all((change.versions ?? []).map((v) => this.versionToStored(v))),
      Promise.all((change.transactions ?? []).map((tx) => this.encodeTransaction(tx))),
    ]);
    await this.raw.commit({
      expectedRevision: change.expectedRevision,
      group,
      versions,
      deleteGroupId: change.deleteGroupId,
      transactions,
    });
  }

  private async groupToStored(group: RuleGroup): Promise<StoredRuleGroupRecord> {
    const encrypted: EncryptedGroupFields = { name: group.name, type: group.type, createdAt: group.createdAt };
    const { cipherPayload, iv } = await this.crypto.encrypt(encrypted);
    return {
      id: group.id,
      subCategoryId: group.subCategoryId,
      status: group.status,
      startsOn: group.startsOn,
      endsOn: group.endsOn,
      revision: group.revision,
      updatedAt: group.updatedAt,
      cipherPayload,
      iv,
    };
  }

  private async groupToDomain(record: StoredRuleGroupRecord): Promise<RuleGroup> {
    const fields = await this.crypto.decrypt<EncryptedGroupFields>(record.cipherPayload, record.iv);
    return {
      id: record.id,
      subCategoryId: record.subCategoryId,
      status: record.status,
      startsOn: record.startsOn,
      endsOn: record.endsOn,
      revision: record.revision,
      updatedAt: record.updatedAt,
      ...fields,
    };
  }

  private async versionToStored(version: RuleVersion): Promise<StoredRuleVersionRecord> {
    const encrypted: EncryptedVersionFields = {
      amount: version.amount,
      instrumentId: version.instrumentId,
      repeats: version.repeats,
      dayOfMonth: version.dayOfMonth,
      monthOfYear: version.monthOfYear,
      createdAt: version.createdAt,
    };
    const { cipherPayload, iv } = await this.crypto.encrypt(encrypted);
    return {
      id: version.id,
      ruleGroupId: version.ruleGroupId,
      version: version.version,
      state: version.state,
      startDate: version.startDate,
      endDate: version.endDate,
      cipherPayload,
      iv,
    };
  }

  private async versionToDomain(record: StoredRuleVersionRecord): Promise<RuleVersion> {
    const fields = await this.crypto.decrypt<EncryptedVersionFields>(record.cipherPayload, record.iv);
    return {
      id: record.id,
      ruleGroupId: record.ruleGroupId,
      version: record.version,
      state: record.state,
      startDate: record.startDate,
      endDate: record.endDate,
      ...fields,
    };
  }
}
