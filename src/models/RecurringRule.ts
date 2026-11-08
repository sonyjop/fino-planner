import type { ISODateString, MonthKey, TransactionType } from './common';
import type { Transaction } from './Transaction';

export type RuleCadence = 'monthly' | 'quarterly' | 'yearly';

/** Stored on the group and set by the user: Pause, Resume, Stop rule (architecture.md §2.4 G1). */
export type RuleGroupStatus = 'active' | 'paused' | 'stopped';

/** What the app shows: the stored status, or 'inactive' once the rule's end date has passed. */
export type RuleStatus = RuleGroupStatus | 'inactive';

/** Exactly one 'latest' per group. A 'replaced' version applies to no day — it is history only. */
export type RuleVersionState = 'latest' | 'old' | 'replaced';

/**
 * What a rule is and whether it runs (architecture.md §2.4). Name, type and sub-category are
 * fixed at creation. `startsOn`/`endsOn` are the rule's overall range, kept in step with the
 * versions so a month outside it is ruled out without reading versions. `revision` guards
 * against two saves at once: every save expects the revision it was planned from.
 */
export interface RuleGroup {
  id: string;
  name: string;
  type: TransactionType;
  /** -> MetadataItem.id under a 'category' group. The category itself is derived. */
  subCategoryId: string;
  status: RuleGroupStatus;
  startsOn: ISODateString;
  /** Undefined = never ending. */
  endsOn?: ISODateString;
  revision: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** The terms of a rule over one inclusive date range. Versions of a group never overlap. */
export interface RuleVersion {
  /** What a recorded month's `ruleId` points at. */
  id: string;
  ruleGroupId: string;
  /** 1, 2, 3… unique and consecutive within the group, never reused. */
  version: number;
  state: RuleVersionState;
  /** First day in force, inclusive. */
  startDate: ISODateString;
  /** Last day in force, inclusive. Undefined = open-ended. */
  endDate?: ISODateString;
  amount: number;
  /** Default instrument, pre-filled when a month is completed. */
  instrumentId?: string;
  repeats: RuleCadence;
  /** 1–31, clamped to the month's last day. */
  dayOfMonth: number;
  /** 'yearly': the month it fires in. 'quarterly': the first month of the cycle. */
  monthOfYear?: number;
  createdAt: ISODateString;
}

/** One group with everything the rule logic needs to decide about it (src/domain/rules.ts). */
export interface RuleSnapshot {
  group: RuleGroup;
  /** Ordered by version number. */
  versions: RuleVersion[];
  /** Months with a stored transaction of this rule: completed, skipped, or completed and set back to planned. */
  recordedMonths: MonthKey[];
}

/** Everything one save writes, committed in one database transaction (architecture.md §5). */
export interface RuleChangeSet {
  /** The revision the change was planned from; absent when creating. */
  expectedRevision?: number;
  group?: RuleGroup;
  /** New versions, and existing ones with a new end date or state. */
  versions?: RuleVersion[];
  /** Removes the group and all its versions. */
  deleteGroupId?: string;
  /** The rule's months written with it: a completed month and the months it skips (architecture.md §2.5 M4). */
  transactions?: Transaction[];
}

/** One rule as the Rules screen lists it. */
export interface RuleSummary {
  group: RuleGroup;
  latest: RuleVersion;
  status: RuleStatus;
}
