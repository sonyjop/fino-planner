import { nextDueDate, occurrenceFor } from '../domain/rules';
import type { RuleGroup, RuleVersion } from '../models/RecurringRule';
import type { Transaction } from '../models/Transaction';
import { ruleRepository, transactionRepository } from '../repositories';
import { pad2, todayDateString } from '../utils/date';
import { RuleService } from './RuleService';

/**
 * Pure — no persistence at all. Rule-derived planned occurrences are never stored; every
 * month is recomputed from the rules (architecture.md §2.5). Which version applies is
 * decided by `occurrenceFor`, and nothing else.
 *
 * The synthetic id (`virtual:<ruleId>:<monthKey>`) lets the UI recognize a not-yet-real item —
 * only completing one (via OccurrenceService) ever creates an actual stored row.
 */
export function computeVirtualPlannedTransactions(
  groups: RuleGroup[],
  versions: RuleVersion[],
  year: number,
  month: number,
): Transaction[] {
  const monthKey = `${year}-${pad2(month)}`;
  const now = new Date().toISOString();
  const results: Transaction[] = [];

  for (const group of groups) {
    const occurrence = occurrenceFor({ group, versions: versions.filter((v) => v.ruleGroupId === group.id) }, year, month);
    if (!occurrence) continue;
    const { version, date } = occurrence;
    results.push({
      id: `virtual:${version.id}:${monthKey}`,
      title: group.name,
      plannedAmount: version.amount,
      type: group.type,
      subCategoryId: group.subCategoryId,
      instrumentId: version.instrumentId,
      date,
      statusKind: 'planned',
      ruleId: version.id,
      ruleGroupId: group.id,
      occurrenceMonthKey: monthKey,
      monthKey,
      year,
      createdAt: now,
      updatedAt: now,
    });
  }

  return results;
}

function occurrenceIdentity(tx: Transaction): string {
  return `${tx.ruleGroupId}:${tx.occurrenceMonthKey}`;
}

/**
 * Pure — merges what's genuinely stored for a month (adhoc planned entries, and anything
 * completed) with that month's computed virtual occurrences, dropping a virtual one wherever
 * a stored row claims the same occurrence (lineage + scheduled month). `claimants` are the
 * stored rows whose occurrence month is in range, wherever their date now sits — so a
 * completed occurrence moved into another month still claims its origin month, and never
 * the month it moved into. Shared by the Cashflow month view and the FY summary so a
 * completed occurrence counts exactly once.
 */
export function mergeStoredWithVirtual(
  stored: Transaction[],
  virtual: Transaction[],
  claimants: Transaction[],
): Transaction[] {
  const claimed = new Set(claimants.filter((tx) => tx.ruleGroupId).map(occurrenceIdentity));
  const unclaimed = virtual.filter((tx) => !claimed.has(occurrenceIdentity(tx)));
  return [...stored, ...unclaimed];
}

export const RuleEngineService = {
  /** Convenience wrapper — fetches every group and version, then delegates to the pure function above. */
  async getPlannedForMonth(year: number, month: number): Promise<Transaction[]> {
    const [groups, versions] = await Promise.all([ruleRepository.getGroups(), ruleRepository.getAllVersions()]);
    return computeVirtualPlannedTransactions(groups, versions, year, month);
  },

  /**
   * `lastExecutedDate` is the newest date among the rule's completed months; `nextDueDate`
   * the first occurrence from today whose month isn't recorded. Neither is stored, so they
   * can never go stale.
   */
  async getExecutionInfo(ruleGroupId: string): Promise<{ lastExecutedDate?: string; nextDueDate?: string }> {
    const [snapshot, recorded] = await Promise.all([
      RuleService.get(ruleGroupId),
      transactionRepository.getByRuleGroupId(ruleGroupId),
    ]);
    const completed = recorded.filter((tx) => tx.statusKind === 'actual').map((tx) => tx.date);
    const lastExecutedDate = completed.length ? completed.reduce((latest, date) => (date > latest ? date : latest)) : undefined;
    return { lastExecutedDate, nextDueDate: nextDueDate(snapshot, todayDateString()) };
  },
};
