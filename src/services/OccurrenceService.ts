import type { Transaction } from '../models/Transaction';
import { transactionRepository } from '../repositories';
import { createId } from '../utils/id';
import { domainEvents } from './domainEvents';
import { MetadataService } from './MetadataService';

/** What completing a month may set; type and sub-category come from the rule. */
export type CompleteOccurrenceInput = Partial<Pick<Transaction, 'title' | 'actualAmount' | 'date' | 'instrumentId' | 'notes'>>;

/**
 * A rule's months (architecture.md §2.5). Completing a computed occurrence is the only way it
 * becomes a stored row: it keeps the rule's planned amount and is linked to the version and
 * month it came from, which then count as recorded.
 */
export const OccurrenceService = {
  async complete(occurrence: Transaction, input: CompleteOccurrenceInput): Promise<Transaction> {
    const { ruleId, ruleGroupId, occurrenceMonthKey } = occurrence;
    if (!ruleId || !ruleGroupId || !occurrenceMonthKey) throw new Error('Only a rule occurrence can be completed here');
    const claims = await transactionRepository.getByOccurrenceMonthRange(occurrenceMonthKey, occurrenceMonthKey);
    if (claims.some((tx) => tx.ruleGroupId === ruleGroupId)) throw new Error('This month of the rule is already recorded');

    const date = input.date ?? occurrence.date;
    const now = new Date().toISOString();
    const transaction: Transaction = {
      id: createId(),
      title: input.title ?? occurrence.title,
      plannedAmount: occurrence.plannedAmount,
      actualAmount: input.actualAmount ?? occurrence.plannedAmount,
      type: occurrence.type,
      subCategoryId: occurrence.subCategoryId,
      date,
      statusKind: 'actual',
      instrumentId: 'instrumentId' in input ? input.instrumentId : occurrence.instrumentId,
      notes: input.notes,
      ruleId,
      ruleGroupId,
      occurrenceMonthKey,
      monthKey: date.slice(0, 7),
      year: Number(date.slice(0, 4)),
      createdAt: now,
      updatedAt: now,
    };
    await transactionRepository.save(transaction);
    await MetadataService.markUsed([transaction.subCategoryId, transaction.instrumentId]);
    await domainEvents.emit({ type: 'transactionsChanged', dates: [date, `${occurrenceMonthKey}-01`] });
    return transaction;
  },
};
