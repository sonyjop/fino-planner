import { addMonths, format, parseISO, subDays } from 'date-fns';
import type { MonthKey, TransactionType } from '../models/common';
import type {
  RuleCadence,
  RuleChangeSet,
  RuleGroup,
  RuleGroupStatus,
  RuleSnapshot,
  RuleStatus,
  RuleVersion,
} from '../models/RecurringRule';
import type { PaymentLine, Transaction } from '../models/Transaction';
import { daysInMonth, pad2, todayDateString } from '../utils/date';
import { createId } from '../utils/id';
import { formatDate } from '../utils/rule';
import { checkedPayments, paymentsTotal } from './payments';

/**
 * Every recurring-rule rule lives here, and nowhere else (architecture.md §2.4–2.5). Pure:
 * no storage and no UI. Planners take a snapshot and return a change set — everything one
 * save writes — which RuleService hands to ruleRepository.commit.
 */

/** A refusal the user should see, worded for the screen. */
export class RuleValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleValidationError';
  }
}

/** The part of a rule a version holds — what a save can change. */
export interface RuleTerms {
  amount: number;
  instrumentId?: string;
  repeats: RuleCadence;
  dayOfMonth: number;
  monthOfYear?: number;
  endDate?: string;
}

export interface CreateRuleInput extends RuleTerms {
  name: string;
  type: TransactionType;
  subCategoryId: string;
  startDate: string;
}

/**
 * The full terms of the version being saved, as the edit form holds them. The identity
 * fields may be sent, but only unchanged (G2).
 */
export interface ReviseRuleInput extends RuleTerms {
  startDate: string;
  name?: string;
  type?: TransactionType;
  subCategoryId?: string;
}

export interface PlanContext {
  now: string;
  /** Today as 'YYYY-MM-DD' — decides which months have fallen due (M4). */
  today: string;
  newId: () => string;
  /** Whether a sub-category or instrument id exists in Master Data (V8). Unchecked when absent. */
  isKnownItem?: (id: string) => boolean;
}

export function planContext(isKnownItem?: (id: string) => boolean): PlanContext {
  return { now: new Date().toISOString(), today: todayDateString(), newId: createId, isKnownItem };
}

export type RevisionPlan =
  | { kind: 'unchanged' }
  | { kind: 'refused'; reason: string; earliestStart?: string }
  | { kind: 'saved'; change: RuleChangeSet; version: RuleVersion };

/** A rule's planned occurrence in one month: which version applies, and on which day. */
export interface Occurrence {
  version: RuleVersion;
  date: string;
}

/** A month that fell due and has no entry (M4). */
export interface MissedMonth {
  monthKey: MonthKey;
  occurrence: Occurrence;
}

/**
 * What completing a month may set; type and sub-category come from the rule. Without
 * `payments`, the month is paid in one line: `instrumentId` (else the rule's default) at
 * `actualAmount` (else the rule's amount).
 */
export interface CompleteMonthInput {
  title?: string;
  actualAmount?: number;
  date?: string;
  instrumentId?: string;
  payments?: PaymentLine[];
  notes?: string;
}

const IDENTITY_FIXED = "Name, sub-category and type can't be changed. Add a new rule instead.";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// --- Dates -----------------------------------------------------------------------

function dayBefore(date: string): string {
  return format(subDays(parseISO(date), 1), 'yyyy-MM-dd');
}

function firstDayAfterMonth(monthKey: MonthKey): string {
  return format(addMonths(parseISO(`${monthKey}-01`), 1), 'yyyy-MM-dd');
}

function nextMonthKey(monthKey: MonthKey): MonthKey {
  const [year, month] = monthKey.split('-').map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${pad2(month + 1)}`;
}

function previousMonthKey(monthKey: MonthKey): MonthKey {
  const [year, month] = monthKey.split('-').map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${pad2(month - 1)}`;
}

function earlier(a: string, b: string | undefined): string {
  return b !== undefined && b < a ? b : a;
}

// --- Validation (V8) ---------------------------------------------------------------

/** The form's empty instrument and a monthly rule's leftover month mean nothing. */
function normalizeTerms(terms: RuleTerms): RuleTerms {
  return {
    amount: terms.amount,
    instrumentId: terms.instrumentId || undefined,
    repeats: terms.repeats,
    dayOfMonth: terms.dayOfMonth,
    monthOfYear: terms.repeats === 'monthly' ? undefined : terms.monthOfYear,
    endDate: terms.endDate || undefined,
  };
}

function sameTerms(a: RuleTerms, b: RuleTerms): boolean {
  const [x, y] = [normalizeTerms(a), normalizeTerms(b)];
  return (
    x.amount === y.amount &&
    x.instrumentId === y.instrumentId &&
    x.repeats === y.repeats &&
    x.dayOfMonth === y.dayOfMonth &&
    x.monthOfYear === y.monthOfYear &&
    x.endDate === y.endDate
  );
}

function termsProblem(terms: RuleTerms & { startDate: string }, isKnownItem?: (id: string) => boolean): string | undefined {
  const { amount, dayOfMonth, repeats, monthOfYear, startDate, instrumentId } = terms;
  const endDate = terms.endDate || undefined;
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter an amount above ₹0.';
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
    return 'The day of the month must be between 1 and 31.';
  }
  if (repeats !== 'monthly' && !(Number.isInteger(monthOfYear) && monthOfYear! >= 1 && monthOfYear! <= 12)) {
    return 'Pick the month for a quarterly or yearly rule.';
  }
  if (!ISO_DATE.test(startDate)) return 'Pick a start date.';
  if (endDate !== undefined && !ISO_DATE.test(endDate)) return 'Pick a valid end date.';
  if (endDate !== undefined && endDate < startDate) return "The end date can't be before the start date.";
  if (instrumentId && isKnownItem && !isKnownItem(instrumentId)) return 'That instrument no longer exists.';
  return undefined;
}

/** Why a new rule can't be saved, or undefined when it can. */
export function validateRule(input: CreateRuleInput, isKnownItem?: (id: string) => boolean): string | undefined {
  if (!input.name.trim()) return 'Enter a rule name.';
  if (!input.subCategoryId) return 'Pick a sub-category.';
  if (isKnownItem && !isKnownItem(input.subCategoryId)) return 'That sub-category no longer exists.';
  return termsProblem(input, isKnownItem);
}

// --- Reading a rule ------------------------------------------------------------------

/** The one version marked latest. */
export function latestVersion(versions: RuleVersion[]): RuleVersion {
  const latest = versions.find((v) => v.state === 'latest');
  if (!latest) throw new Error('A rule group has no latest version');
  return latest;
}

/** G1: Stopped, else Inactive once the end date has passed, else the stored status. */
export function ruleStatus(group: RuleGroup, today: string): RuleStatus {
  if (group.status === 'stopped') return 'stopped';
  if (group.endsOn !== undefined && group.endsOn < today) return 'inactive';
  return group.status;
}

/** V4: the first day of the month after the last recorded month; none while nothing is recorded. */
export function earliestStart(snapshot: Pick<RuleSnapshot, 'recordedMonths'>): string | undefined {
  if (snapshot.recordedMonths.length === 0) return undefined;
  return firstDayAfterMonth([...snapshot.recordedMonths].sort().at(-1)!);
}

/** V2: the applied version whose range holds the date; the newest if two do. */
export function versionInForceOn(versions: RuleVersion[], date: string): RuleVersion | undefined {
  return versions
    .filter((v) => v.state !== 'replaced' && v.startDate <= date && (v.endDate === undefined || date <= v.endDate))
    .reduce<RuleVersion | undefined>((newest, v) => (!newest || v.version > newest.version ? v : newest), undefined);
}

function firesIn(version: RuleVersion, month: number): boolean {
  if (version.repeats === 'monthly') return true;
  if (!version.monthOfYear) return false;
  if (version.repeats === 'quarterly') return (((month - version.monthOfYear) % 3) + 3) % 3 === 0;
  return version.monthOfYear === month;
}

/**
 * M1–M3: the rule's occurrence in a month, if any. A version applies when it isn't replaced,
 * its schedule falls in the month, it starts by the month's last day and its due date is
 * within its end date — so it applies to the month it starts in even when its due day comes
 * before its start date. The newest applicable version wins. Recorded months are left to
 * the merge in TransactionService.getForMonth.
 */
export function occurrenceFor(
  rule: Pick<RuleSnapshot, 'group' | 'versions'>,
  year: number,
  month: number,
): Occurrence | undefined {
  const { group, versions } = rule;
  if (group.status !== 'active') return undefined;
  const monthKey = `${year}-${pad2(month)}`;
  const lastDay = daysInMonth(year, month);
  const monthStart = `${monthKey}-01`;
  const monthEnd = `${monthKey}-${pad2(lastDay)}`;
  if (group.startsOn > monthEnd || (group.endsOn !== undefined && group.endsOn < monthStart)) return undefined;

  let chosen: Occurrence | undefined;
  for (const version of versions) {
    if (version.state === 'replaced' || version.startDate > monthEnd || !firesIn(version, month)) continue;
    const date = `${monthKey}-${pad2(Math.min(version.dayOfMonth, lastDay))}`;
    if (version.endDate !== undefined && date > version.endDate) continue;
    if (!chosen || version.version > chosen.version.version) chosen = { version, date };
  }
  return chosen;
}

/** The first occurrence on or after `from` whose month isn't recorded. */
export function nextDueDate(snapshot: RuleSnapshot, from: string): string | undefined {
  const [fromYear, fromMonth] = from.split('-').map(Number);
  for (let offset = 0; offset < 37; offset++) {
    const index = fromMonth - 1 + offset;
    const year = fromYear + Math.floor(index / 12);
    const month = (index % 12) + 1;
    const occurrence = occurrenceFor(snapshot, year, month);
    if (occurrence && occurrence.date >= from && !snapshot.recordedMonths.includes(`${year}-${pad2(month)}`)) {
      return occurrence.date;
    }
  }
  return undefined;
}

/**
 * M4: every month of the rule — worked out as if it were active — that fell due before today
 * and has no entry, from the rule's start up to the month before `beforeMonth` (or up to this
 * month). Starting from the rule's start also catches a month left unpaid after paying ahead.
 */
export function missedMonths(snapshot: RuleSnapshot, today: string, beforeMonth?: MonthKey): MissedMonth[] {
  const asActive = { group: { ...snapshot.group, status: 'active' as const }, versions: snapshot.versions };
  const recorded = new Set(snapshot.recordedMonths);
  const thisMonth = today.slice(0, 7);
  const last = beforeMonth !== undefined && previousMonthKey(beforeMonth) < thisMonth ? previousMonthKey(beforeMonth) : thisMonth;
  const missed: MissedMonth[] = [];
  for (let monthKey = snapshot.group.startsOn.slice(0, 7); monthKey <= last; monthKey = nextMonthKey(monthKey)) {
    const [year, month] = monthKey.split('-').map(Number);
    const occurrence = occurrenceFor(asActive, year, month);
    if (occurrence && occurrence.date < today && !recorded.has(monthKey)) missed.push({ monthKey, occurrence });
  }
  return missed;
}

// --- Planning saves -------------------------------------------------------------------

/** A stored entry for one month of the rule, skipped unless overridden. */
function monthEntry(group: RuleGroup, { monthKey, occurrence }: MissedMonth, ctx: PlanContext): Transaction {
  return {
    id: ctx.newId(),
    title: group.name,
    plannedAmount: occurrence.version.amount,
    type: group.type,
    subCategoryId: group.subCategoryId,
    date: occurrence.date,
    statusKind: 'skipped',
    ruleId: occurrence.version.id,
    ruleGroupId: group.id,
    occurrenceMonthKey: monthKey,
    monthKey: occurrence.date.slice(0, 7),
    year: Number(occurrence.date.slice(0, 4)),
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
}

function skippedEntries(snapshot: RuleSnapshot, ctx: PlanContext, beforeMonth?: MonthKey): Transaction[] {
  return missedMonths(snapshot, ctx.today, beforeMonth).map((missed) => monthEntry(snapshot.group, missed, ctx));
}

/** The month's planned occurrence, refusing a month that already has an entry or has nothing planned. */
function plannedMonth(snapshot: RuleSnapshot, monthKey: MonthKey): MissedMonth {
  if (snapshot.recordedMonths.includes(monthKey)) throw new RuleValidationError('This month of the rule is already recorded');
  const [year, month] = monthKey.split('-').map(Number);
  const occurrence = occurrenceFor(snapshot, year, month);
  if (!occurrence) throw new RuleValidationError('This month has nothing planned for the rule');
  return { monthKey, occurrence };
}

/** Writing a rule's months bumps its revision, so two saves planned from one snapshot can't both land. */
function withMonths(snapshot: RuleSnapshot, transactions: Transaction[], ctx: PlanContext): RuleChangeSet {
  const { group } = snapshot;
  return { expectedRevision: group.revision, group: { ...group, revision: group.revision + 1, updatedAt: ctx.now }, transactions };
}

/**
 * M4: completing a month records it with the rule's planned amount and the rule's default
 * instrument as planned, the payments as actual, and skips every earlier month that fell due
 * unpaid. Throws PaymentValidationError for payments that can't be saved.
 */
export function planComplete(
  snapshot: RuleSnapshot,
  monthKey: MonthKey,
  input: CompleteMonthInput,
  ctx: PlanContext = planContext(),
): RuleChangeSet {
  const planned = plannedMonth(snapshot, monthKey);
  const { version } = planned.occurrence;
  const date = input.date ?? planned.occurrence.date;
  const payments = checkedPayments(
    input.payments ?? [
      { instrumentId: 'instrumentId' in input ? input.instrumentId : version.instrumentId, amount: input.actualAmount ?? version.amount },
    ],
  );
  const completed: Transaction = {
    ...monthEntry(snapshot.group, planned, ctx),
    title: input.title ?? snapshot.group.name,
    statusKind: 'actual',
    actualAmount: paymentsTotal(payments),
    payments,
    date,
    monthKey: date.slice(0, 7),
    year: Number(date.slice(0, 4)),
    instrumentId: version.instrumentId,
    notes: input.notes,
  };
  return withMonths(snapshot, [completed, ...skippedEntries(snapshot, ctx, monthKey)], ctx);
}

/** "Skip this month" — only that month, past or future. */
export function planSkip(snapshot: RuleSnapshot, monthKey: MonthKey, ctx: PlanContext = planContext()): RuleChangeSet {
  return withMonths(snapshot, [monthEntry(snapshot.group, plannedMonth(snapshot, monthKey), ctx)], ctx);
}

/** V1: the group and its first version. Throws RuleValidationError for invalid input. */
export function planCreate(input: CreateRuleInput, ctx: PlanContext = planContext()): RuleChangeSet {
  const problem = validateRule(input, ctx.isKnownItem);
  if (problem) throw new RuleValidationError(problem);
  const terms = normalizeTerms(input);
  const group: RuleGroup = {
    id: ctx.newId(),
    name: input.name.trim(),
    type: input.type,
    subCategoryId: input.subCategoryId,
    status: 'active',
    startsOn: input.startDate,
    endsOn: terms.endDate,
    revision: 1,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
  const first: RuleVersion = {
    id: ctx.newId(),
    ruleGroupId: group.id,
    version: 1,
    state: 'latest',
    startDate: input.startDate,
    ...terms,
    createdAt: ctx.now,
  };
  return { group, versions: [first] };
}

/**
 * V3–V6. Saving the terms with start date S:
 * - nothing changed → unchanged;
 * - S before the earliest allowed start (V4) → refused;
 * - otherwise a new latest version starts on S. Every applied version starting on or after S
 *   is replaced — and so is the latest one when only the date changed (moving it). The
 *   version left running before S ends on S − 1, keeping an earlier end of its own.
 */
export function planRevision(snapshot: RuleSnapshot, input: ReviseRuleInput, ctx: PlanContext = planContext()): RevisionPlan {
  const { group, versions } = snapshot;
  const refused = (reason: string): RevisionPlan => ({ kind: 'refused', reason });

  if (group.status === 'stopped') return refused("This rule is stopped and can't be changed.");
  if (
    (input.name !== undefined && input.name.trim() !== group.name) ||
    (input.type !== undefined && input.type !== group.type) ||
    (input.subCategoryId !== undefined && input.subCategoryId !== group.subCategoryId)
  ) {
    return refused(IDENTITY_FIXED);
  }
  const problem = termsProblem(input, ctx.isKnownItem);
  if (problem) return refused(problem);

  const latest = latestVersion(versions);
  const start = input.startDate;
  const termsChanged = !sameTerms(input, latest);
  if (!termsChanged && start === latest.startDate) return { kind: 'unchanged' };

  const earliest = earliestStart(snapshot);
  if (earliest !== undefined && start < earliest) {
    return { kind: 'refused', reason: `Choose a start date on or after ${formatDate(earliest)}.`, earliestStart: earliest };
  }

  const applied = versions.filter((v) => v.state !== 'replaced');
  const replaces = (v: RuleVersion) => v.startDate >= start || (!termsChanged && v.id === latest.id);
  // A replaced version never has recorded months (V4). The earliest-start limit already
  // ensures that, except when only the date changes and the latest version moves later.
  const recordedUnder = (v: RuleVersion) =>
    snapshot.recordedMonths.some((m) => m >= v.startDate.slice(0, 7) && (v.endDate === undefined || m <= v.endDate.slice(0, 7)));
  if (applied.some((v) => replaces(v) && recordedUnder(v))) {
    return refused("This version already has recorded months, so its start date can't be moved.");
  }
  const replaced = applied.filter(replaces).map((v): RuleVersion => ({ ...v, state: 'replaced' }));
  const kept = applied.filter((v) => !replaces(v));

  // The version left running before S: the latest one keeps an earlier end of its own; an
  // older one that ran up to the version being replaced now runs up to S instead.
  const before = kept.at(-1);
  let ended: RuleVersion | undefined;
  if (before) {
    const until = dayBefore(start);
    const next = applied.find((v) => v.version > before.version);
    const ranUpToNext = next !== undefined && before.endDate === dayBefore(next.startDate);
    const endDate = before.id !== latest.id && (ranUpToNext || before.endDate === undefined) ? until : earlier(until, before.endDate);
    ended = { ...before, state: 'old', endDate };
  }

  const created: RuleVersion = {
    id: ctx.newId(),
    ruleGroupId: group.id,
    version: Math.max(...versions.map((v) => v.version)) + 1,
    state: 'latest',
    startDate: start,
    ...normalizeTerms(input),
    createdAt: ctx.now,
  };
  const startsOn = [...kept.map((v) => v.startDate), start].sort()[0];
  return {
    kind: 'saved',
    version: created,
    change: {
      expectedRevision: group.revision,
      group: { ...group, startsOn, endsOn: created.endDate, revision: group.revision + 1, updatedAt: ctx.now },
      versions: [...replaced, ...(ended ? [ended] : []), created],
    },
  };
}

function planStatus(
  snapshot: RuleSnapshot,
  status: RuleGroupStatus,
  allowedFrom: RuleGroupStatus[],
  refusal: string,
  ctx: PlanContext,
): RuleChangeSet {
  const { group } = snapshot;
  if (!allowedFrom.includes(group.status)) throw new RuleValidationError(refusal);
  return {
    expectedRevision: group.revision,
    group: { ...group, status, revision: group.revision + 1, updatedAt: ctx.now },
    transactions: skippedEntries(snapshot, ctx),
  };
}

/**
 * G1/G3: status changes touch the group, never a version. Each first skips the months that
 * fell due unpaid — for Resume, the ones missed while the rule was paused.
 */
export function planPause(snapshot: RuleSnapshot, ctx: PlanContext = planContext()): RuleChangeSet {
  return planStatus(snapshot, 'paused', ['active'], 'Only an active rule can be paused.', ctx);
}

export function planResume(snapshot: RuleSnapshot, ctx: PlanContext = planContext()): RuleChangeSet {
  return planStatus(snapshot, 'active', ['paused'], 'Only a paused rule can be resumed.', ctx);
}

export function planStop(snapshot: RuleSnapshot, ctx: PlanContext = planContext()): RuleChangeSet {
  return planStatus(snapshot, 'stopped', ['active', 'paused'], 'This rule is already stopped.', ctx);
}

/** G4: only while nothing is recorded; after that a rule can only be stopped. */
export function planDelete(snapshot: RuleSnapshot): RuleChangeSet {
  if (snapshot.recordedMonths.length > 0) {
    throw new RuleValidationError("This rule has recorded months, so it can't be deleted. Stop it instead.");
  }
  return { expectedRevision: snapshot.group.revision, deleteGroupId: snapshot.group.id };
}
