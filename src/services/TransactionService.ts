import type { TransactionType } from '../models/common';
import { checkedPayments, paymentsTotal } from '../domain/payments';
import type { PaymentLine, Transaction, TransactionStatusKind } from '../models/Transaction';
import { transactionRepository } from '../repositories';
import { createId } from '../utils/id';
import { pad2, todayDateString } from '../utils/date';
import { domainEvents } from './domainEvents';
import { MetadataService } from './MetadataService';
import { mergeStoredWithVirtual, RuleEngineService } from './RuleEngineService';

export interface CreateTransactionInput {
  title: string;
  /** What's planned. Ignored (forced to 0) when creating an adhoc transaction directly as completed. */
  plannedAmount?: number;
  /** What was actually paid. Only kept while completed; defaults to plannedAmount when completing. */
  actualAmount?: number;
  type: TransactionType;
  /** The leaf only — the category is derived from it (architecture.md §2.2). */
  subCategoryId: string;
  date?: string; // defaults to today (architecture.md §2.1 — "auto = entry date unless changed")
  notes?: string;
  /** Optional card/UPI/bank instrument — the payment mode is derived from it. */
  instrumentId?: string;
  /** Freely bidirectional, settable at creation too (basic-usecases.txt Cashflow #7). Defaults to 'planned'. */
  statusKind?: TransactionStatusKind;
  /**
   * How a completed transaction was paid; the actual amount becomes their total. Without it,
   * completing records one line: the planned instrument at actualAmount (or the plan).
   */
  payments?: PaymentLine[];
}

/**
 * Fields an edit may change. A rule month's link to its rule (ruleId, ruleGroupId,
 * occurrenceMonthKey) is set by OccurrenceService.complete and never changes.
 */
export type UpdateTransactionInput = Partial<CreateTransactionInput>;

function nowIso(): string {
  return new Date().toISOString();
}

/** A rule-linked row's claim on its occurrence month moves that month's planned figures too. */
function usedIds(tx: Transaction): (string | undefined)[] {
  return [tx.subCategoryId, tx.instrumentId, ...(tx.payments ?? []).map((line) => line.instrumentId)];
}

function occurrenceMonthDates(tx: Transaction): string[] {
  return tx.occurrenceMonthKey ? [`${tx.occurrenceMonthKey}-01`] : [];
}

export const TransactionService = {
  /**
   * Rule-derived planned items are never stored (RuleEngineService) — this merges whatever's
   * genuinely in the DB for the month with freshly computed virtual planned occurrences,
   * minus those already claimed by a stored row, wherever that row's date now sits.
   */
  async getForMonth(year: number, month: number): Promise<Transaction[]> {
    const monthKey = `${year}-${pad2(month)}`;
    const [stored, virtual, claimants] = await Promise.all([
      transactionRepository.getByMonth(year, month),
      RuleEngineService.getPlannedForMonth(year, month),
      transactionRepository.getByOccurrenceMonthRange(monthKey, monthKey),
    ]);
    return mergeStoredWithVirtual(stored, virtual, claimants);
  },

  /**
   * One-off entries only — a rule's months are completed through OccurrenceService.
   * transactions.feature: created as planned -> plannedAmount = the entered value. Created
   * directly as completed -> nothing was planned, so plannedAmount = 0, and the payments (one
   * line of the entered value, unless split) make up the actual amount.
   */
  async create(input: CreateTransactionInput): Promise<Transaction> {
    const date = input.date ?? todayDateString();
    const now = nowIso();
    const statusKind = input.statusKind ?? 'planned';
    const plannedAmount = statusKind === 'actual' ? 0 : (input.plannedAmount ?? 0);
    const payments =
      statusKind === 'actual'
        ? checkedPayments(input.payments ?? [{ instrumentId: input.instrumentId, amount: input.actualAmount ?? input.plannedAmount ?? 0 }])
        : undefined;

    const transaction: Transaction = {
      id: createId(),
      title: input.title,
      plannedAmount,
      actualAmount: payments ? paymentsTotal(payments) : undefined,
      type: input.type,
      subCategoryId: input.subCategoryId,
      date,
      statusKind,
      instrumentId: input.instrumentId ?? payments?.find((line) => line.instrumentId)?.instrumentId,
      payments,
      notes: input.notes,
      monthKey: date.slice(0, 7),
      year: Number(date.slice(0, 4)),
      createdAt: now,
      updatedAt: now,
    };
    await transactionRepository.save(transaction);
    await MetadataService.markUsed(usedIds(transaction));
    await domainEvents.emit({ type: 'transactionsChanged', dates: [date] });
    return transaction;
  },

  /**
   * Completing keeps plannedAmount; the payments make up the actual amount — by default one
   * line, the planned instrument at the plan. Moving back to planned drops the payments and
   * the actual amount, and leaves the plan and its instrument as they were (planned 0 for a
   * transaction that was created directly as completed).
   */
  async update(id: string, changes: UpdateTransactionInput): Promise<Transaction> {
    const existing = await transactionRepository.getById(id);
    if (!existing) throw new Error(`Transaction ${id} not found`);
    const date = changes.date ?? existing.date;
    const statusKind = changes.statusKind ?? existing.statusKind;
    const plannedAmount = changes.plannedAmount ?? existing.plannedAmount;
    const wasCompleted = existing.statusKind === 'actual';
    let payments: PaymentLine[] | undefined;
    if (statusKind === 'actual') {
      const kept = wasCompleted && changes.actualAmount === undefined ? existing.payments : undefined;
      const oneLine: PaymentLine = {
        instrumentId: wasCompleted ? existing.payments?.[0]?.instrumentId : (changes.instrumentId ?? existing.instrumentId),
        amount: changes.actualAmount ?? existing.actualAmount ?? plannedAmount,
      };
      payments = checkedPayments(changes.payments ?? kept ?? [oneLine]);
    }

    const updated: Transaction = {
      ...existing,
      ...changes,
      plannedAmount,
      actualAmount: payments ? paymentsTotal(payments) : undefined,
      payments,
      statusKind,
      date,
      monthKey: date.slice(0, 7),
      year: Number(date.slice(0, 4)),
      updatedAt: nowIso(),
    };
    await transactionRepository.save(updated);
    await MetadataService.markUsed(usedIds(updated));
    await domainEvents.emit({ type: 'transactionsChanged', dates: [existing.date, date] });
    return updated;
  },

  async delete(id: string): Promise<void> {
    const existing = await transactionRepository.getById(id);
    await transactionRepository.delete(id);
    if (existing) {
      await domainEvents.emit({ type: 'transactionsChanged', dates: [existing.date, ...occurrenceMonthDates(existing)] });
    }
  },
};
