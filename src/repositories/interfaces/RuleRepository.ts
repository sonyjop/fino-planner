import type { RuleChangeSet, RuleGroup, RuleVersion } from '../../models/RecurringRule';

/** The rule changed elsewhere (another tab) since it was read; the save wrote nothing. */
export class RuleConflictError extends Error {
  constructor() {
    super('This rule was changed elsewhere. Reopen it and try again.');
    this.name = 'RuleConflictError';
  }
}

/**
 * Rules are written only through `commit` (architecture.md §2.4 V9, §5): a change set
 * planned by src/domain/rules.ts, applied in one database transaction.
 */
export interface RuleRepository {
  getGroups(): Promise<RuleGroup[]>;
  getGroup(id: string): Promise<RuleGroup | undefined>;
  /** Ordered by version number. */
  getVersions(ruleGroupId: string): Promise<RuleVersion[]>;
  getAllVersions(): Promise<RuleVersion[]>;
  getVersion(id: string): Promise<RuleVersion | undefined>;
  /**
   * Writes everything or nothing. Throws RuleConflictError, writing nothing, when the group's
   * stored revision isn't `expectedRevision` — or, for a create, when the group already exists.
   */
  commit(change: RuleChangeSet): Promise<void>;
}
