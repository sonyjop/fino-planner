import { planComplete, planContext, planSkip, type CompleteMonthInput, type PlanContext } from '../domain/rules';
import type { RuleChangeSet, RuleSnapshot } from '../models/RecurringRule';
import type { Transaction } from '../models/Transaction';
import { ruleRepository } from '../repositories';
import { domainEvents } from './domainEvents';
import { MetadataService } from './MetadataService';
import { RuleService } from './RuleService';

export type CompleteOccurrenceInput = CompleteMonthInput;

type MonthPlan = (snapshot: RuleSnapshot, monthKey: string, ctx: PlanContext) => RuleChangeSet;

/** Plans a change to one month of a rule, commits it with the rule, and returns the month's own entry. */
async function writeMonth(occurrence: Transaction, plan: MonthPlan): Promise<Transaction> {
  const { ruleGroupId, occurrenceMonthKey } = occurrence;
  if (!ruleGroupId || !occurrenceMonthKey) throw new Error('Only a rule occurrence can be completed here');
  const change = plan(await RuleService.get(ruleGroupId), occurrenceMonthKey, planContext());
  const written = change.transactions ?? [];
  await MetadataService.markUsed(written.flatMap((tx) => [tx.instrumentId, ...(tx.payments ?? []).map((line) => line.instrumentId)]));
  await ruleRepository.commit(change);
  await domainEvents.emit({
    type: 'transactionsChanged',
    dates: written.flatMap((tx) => [tx.date, `${tx.occurrenceMonthKey}-01`]),
  });
  return written[0];
}

/**
 * A rule's months (architecture.md §2.5). Completing or skipping a computed occurrence is the
 * only way it becomes a stored row; src/domain/rules.ts decides what is written — completing
 * also skips the earlier months that fell due unpaid.
 */
export const OccurrenceService = {
  async complete(occurrence: Transaction, input: CompleteOccurrenceInput): Promise<Transaction> {
    return writeMonth(occurrence, (snapshot, monthKey, ctx) => planComplete(snapshot, monthKey, input, ctx));
  },

  /** "Skip this month". Undoing a skip is deleting its entry (TransactionService.delete). */
  async skip(occurrence: Transaction): Promise<Transaction> {
    return writeMonth(occurrence, planSkip);
  },
};
