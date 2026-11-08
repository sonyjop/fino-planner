import type { ISODateString, MonthKey, TransactionType } from './common';

/**
 * 'skipped' — a rule month that fell due and was never paid, kept as a record (architecture.md
 * §2.4 G3, §2.5 M4). It counts as planned, never as committed.
 */
export type TransactionStatusKind = 'planned' | 'actual' | 'skipped';

/** One instrument's part in paying a completed transaction. No instrument = "not said". */
export interface PaymentLine {
  instrumentId?: string;
  amount: number;
}

export interface Transaction {
  id: string;
  title: string;
  /** What was planned. 0 when the transaction was created directly as completed (unplanned). */
  plannedAmount: number;
  /** What was actually paid/received — always the total of `payments`. Set only while statusKind is 'actual'. */
  actualAmount?: number;
  type: TransactionType;
  /** -> MetadataItem.id under a 'category' group. The category itself is derived, never stored. */
  subCategoryId: string;
  date: ISODateString; // auto = entry date unless changed
  /** Structural marker deciding planned vs. actual bucketing & balance math — not user metadata. */
  statusKind: TransactionStatusKind;
  /**
   * The PLANNED instrument -> MetadataItem.id under a 'paymentMode' group (payment mode derived).
   * What actually paid is in `payments`; going back to planned keeps this one.
   */
  instrumentId?: string;
  /** How a completed transaction was paid — one or more lines. Set only while statusKind is 'actual'. */
  payments?: PaymentLine[];
  notes?: string;
  /** Exact rule VERSION that spawned this, for traceability. */
  ruleId?: string;
  /** Full rule LINEAGE — survives rule edits/versioning. */
  ruleGroupId?: string;
  /**
   * The month the rule scheduled this occurrence for. Set exactly when ruleGroupId is, and
   * never changed afterwards — with ruleGroupId it identifies the occurrence even once the
   * date is edited into another month (architecture.md §2.5).
   */
  occurrenceMonthKey?: MonthKey;
  monthKey: MonthKey;
  year: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}
