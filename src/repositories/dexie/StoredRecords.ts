import type { TransactionStatusKind } from '../../models/Transaction';
import type { RuleGroupStatus, RuleVersionState } from '../../models/RecurringRule';

/**
 * On-disk shape once encryption (architecture.md §8.1) is applied: only the fields
 * Dexie needs to index/query stay as plain columns. Everything else — title, amount,
 * date, notes, instrumentId — lives inside `cipherPayload`.
 */
export interface StoredTransactionRecord {
  id: string;
  monthKey: string;
  year: number;
  subCategoryId: string;
  statusKind: TransactionStatusKind;
  ruleId?: string;
  ruleGroupId?: string;
  occurrenceMonthKey?: string;
  updatedAt: string;
  cipherPayload: string; // base64 AES-GCM ciphertext
  iv: string; // base64, unique per record
}

/**
 * On-disk shape for a rule group: name, type and createdAt live inside `cipherPayload`;
 * status, range and revision stay clear (architecture.md §8.1) — `revision` is what
 * ruleRepository.commit re-reads inside its transaction.
 */
export interface StoredRuleGroupRecord {
  id: string;
  subCategoryId: string;
  status: RuleGroupStatus;
  startsOn: string;
  endsOn?: string;
  revision: number;
  updatedAt: string;
  cipherPayload: string;
  iv: string;
}

/**
 * On-disk shape for a rule version: amount, instrument, schedule and createdAt live inside
 * `cipherPayload`; number, state and dates stay clear.
 */
export interface StoredRuleVersionRecord {
  id: string;
  ruleGroupId: string;
  version: number;
  state: RuleVersionState;
  startDate: string;
  endDate?: string;
  cipherPayload: string;
  iv: string;
}

/**
 * On-disk shape for a persisted FY summary: every figure (months and categories) lives
 * inside `cipherPayload` — only the FY key and updatedAt stay clear.
 */
export interface StoredFiscalYearSummaryRecord {
  fyStartYear: number;
  updatedAt: string;
  cipherPayload: string;
  iv: string;
}
