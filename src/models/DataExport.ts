import type { MetadataGroup } from './MetadataGroup';
import type { RuleGroup, RuleVersion } from './RecurringRule';
import type { Transaction } from './Transaction';

/** Everything the person entered: what an export saves and an import restores. FY summaries are derived and left out. */
export interface DataSnapshot {
  metadataGroups: MetadataGroup[];
  ruleGroups: RuleGroup[];
  ruleVersions: RuleVersion[];
  transactions: Transaction[];
}

export const EXPORT_APP = 'finoPlanner';
export const EXPORT_FORMAT = 1;

/** The export file: a snapshot in the clear (not encrypted), with enough header to recognise it. */
export interface ExportFile extends DataSnapshot {
  app: typeof EXPORT_APP;
  format: number;
  exportedAt: string;
}
