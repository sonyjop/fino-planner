import { describe, expect, it } from 'vitest';
import type { RuleChangeSet, RuleGroup, RuleSnapshot, RuleVersion } from '../models/RecurringRule';
import { PaymentValidationError } from './payments';
import {
  earliestStart,
  nextDueDate,
  occurrenceFor,
  missedMonths,
  planComplete,
  planCreate,
  planDelete,
  planPause,
  planResume,
  planRevision,
  planSkip,
  planStop,
  ruleStatus,
  RuleValidationError,
  versionInForceOn,
  type CreateRuleInput,
  type PlanContext,
  type ReviseRuleInput,
} from './rules';

let seq = 0;
const ctx: PlanContext = { now: '2026-11-02T10:00:00.000Z', today: '2026-11-02', newId: () => `id${++seq}` };

const broadband: CreateRuleInput = {
  name: 'Broadband',
  type: 'expense',
  subCategoryId: 'internet',
  amount: 3500,
  repeats: 'monthly',
  dayOfMonth: 18,
  startDate: '2026-11-07',
};

/** Applies a change set the way the repository would, giving the next snapshot. */
function apply(snapshot: RuleSnapshot | undefined, change: RuleChangeSet): RuleSnapshot {
  const group = change.group ?? snapshot!.group;
  const versions = new Map((snapshot?.versions ?? []).map((v) => [v.id, v]));
  for (const v of change.versions ?? []) versions.set(v.id, v);
  return {
    group,
    versions: [...versions.values()].sort((a, b) => a.version - b.version),
    recordedMonths: snapshot?.recordedMonths ?? [],
  };
}

function create(input: Partial<CreateRuleInput> = {}): RuleSnapshot {
  return apply(undefined, planCreate({ ...broadband, ...input }, ctx));
}

function termsOf(snapshot: RuleSnapshot): ReviseRuleInput {
  const latest = snapshot.versions.find((v) => v.state === 'latest')!;
  const { amount, instrumentId, repeats, dayOfMonth, monthOfYear, endDate, startDate } = latest;
  return { amount, instrumentId, repeats, dayOfMonth, monthOfYear, endDate, startDate };
}

/** Saves a revision that must succeed, returning the next snapshot. */
function revise(snapshot: RuleSnapshot, changes: Partial<ReviseRuleInput>): RuleSnapshot {
  const plan = planRevision(snapshot, { ...termsOf(snapshot), ...changes }, ctx);
  if (plan.kind !== 'saved') throw new Error(`expected a save, got ${JSON.stringify(plan)}`);
  return apply(snapshot, plan.change);
}

function recorded(snapshot: RuleSnapshot, ...months: string[]): RuleSnapshot {
  return { ...snapshot, recordedMonths: [...snapshot.recordedMonths, ...months] };
}

function shape(snapshot: RuleSnapshot): string[] {
  return snapshot.versions.map(
    (v) => `v${v.version} ${v.state} ${v.amount} ${v.startDate}→${v.endDate ?? '∞'}`,
  );
}

function amountIn(snapshot: RuleSnapshot, year: number, month: number): number | undefined {
  return occurrenceFor(snapshot, year, month)?.version.amount;
}

describe('planCreate (V1)', () => {
  it('creates an active group and v1 as the latest version', () => {
    const snapshot = create();
    expect(snapshot.group).toMatchObject({
      name: 'Broadband',
      type: 'expense',
      subCategoryId: 'internet',
      status: 'active',
      startsOn: '2026-11-07',
      revision: 1,
    });
    expect(snapshot.group.endsOn).toBeUndefined();
    expect(shape(snapshot)).toEqual(['v1 latest 3500 2026-11-07→∞']);
  });

  it('is written without an expected revision, since nothing exists yet', () => {
    expect(planCreate(broadband, ctx).expectedRevision).toBeUndefined();
  });

  it.each<[string, Partial<CreateRuleInput>, string]>([
    ['a zero amount', { amount: 0 }, 'Enter an amount above ₹0.'],
    ['a negative amount', { amount: -5 }, 'Enter an amount above ₹0.'],
    ['an amount that is not a number', { amount: Number.NaN }, 'Enter an amount above ₹0.'],
    ['day 0', { dayOfMonth: 0 }, 'The day of the month must be between 1 and 31.'],
    ['day 32', { dayOfMonth: 32 }, 'The day of the month must be between 1 and 31.'],
    ['a fractional day', { dayOfMonth: 1.5 }, 'The day of the month must be between 1 and 31.'],
    ['an end date before the start date', { endDate: '2026-11-06' }, "The end date can't be before the start date."],
    ['a quarterly rule without a month', { repeats: 'quarterly' }, 'Pick the month for a quarterly or yearly rule.'],
    ['a yearly rule with month 13', { repeats: 'yearly', monthOfYear: 13 }, 'Pick the month for a quarterly or yearly rule.'],
    ['an empty name', { name: '  ' }, 'Enter a rule name.'],
  ])('refuses %s (V8)', (_label, input, reason) => {
    expect(() => planCreate({ ...broadband, ...input }, ctx)).toThrow(new RuleValidationError(reason));
  });

  it('refuses a sub-category or instrument that does not exist (V8)', () => {
    const known = new Set(['internet']);
    const strict: PlanContext = { ...ctx, isKnownItem: (id) => known.has(id) };
    expect(() => planCreate({ ...broadband, subCategoryId: 'gone' }, strict)).toThrow(RuleValidationError);
    expect(() => planCreate({ ...broadband, instrumentId: 'gone' }, strict)).toThrow(RuleValidationError);
    expect(() => planCreate(broadband, strict)).not.toThrow();
  });
});

describe('planRevision (V3–V6)', () => {
  it('keeping the start date corrects the latest version: it is replaced (same-day correction)', () => {
    const after = revise(create(), { amount: 3400 });
    expect(shape(after)).toEqual([
      'v1 replaced 3500 2026-11-07→∞',
      'v2 latest 3400 2026-11-07→∞',
    ]);
    expect(amountIn(after, 2026, 11)).toBe(3400);
  });

  it('a later start date starts the next version; the previous one ends the day before', () => {
    const after = revise(create({ startDate: '2026-09-01' }), { amount: 3600, startDate: '2026-12-01' });
    expect(shape(after)).toEqual([
      'v1 old 3500 2026-09-01→2026-11-30',
      'v2 latest 3600 2026-12-01→∞',
    ]);
  });

  it('the previous version keeps its own end date when that is earlier (V3)', () => {
    const ended = create({ startDate: '2026-06-01', endDate: '2026-10-31' });
    const after = revise(ended, { endDate: '2027-03-31', startDate: '2026-11-02' });
    expect(shape(after)).toEqual([
      'v1 old 3500 2026-06-01→2026-10-31',
      'v2 latest 3500 2026-11-02→2027-03-31',
    ]);
    expect(after.group.endsOn).toBe('2027-03-31');
    expect(ruleStatus(after.group, '2026-11-07')).toBe('active');
  });

  it('replaces a scheduled change that has not started, ending v1 the day before the new start', () => {
    let salary = create({ name: 'Salary', type: 'income', amount: 100000, dayOfMonth: 1, startDate: '2026-11-01' });
    salary = revise(salary, { amount: 150000, startDate: '2027-02-01' });
    salary = recorded(salary, '2027-01');
    const after = revise(salary, { amount: 200000 }); // Start Date still shows v2's 1 Feb
    expect(shape(after)).toEqual([
      'v1 old 100000 2026-11-01→2027-01-31',
      'v2 replaced 150000 2027-02-01→∞',
      'v3 latest 200000 2027-02-01→∞',
    ]);
    expect(amountIn(after, 2026, 12)).toBe(100000);
    expect(amountIn(after, 2027, 2)).toBe(200000);
  });

  it('refuses a start date in or before a recorded month, with the earliest allowed date (V4)', () => {
    const rent = recorded(create({ startDate: '2026-09-01', dayOfMonth: 5 }), '2026-10', '2026-11');
    const plan = planRevision(rent, { ...termsOf(rent), amount: 25000, startDate: '2026-11-01' }, ctx);
    expect(plan).toEqual({
      kind: 'refused',
      reason: 'Choose a start date on or after 01 Dec 2026.',
      earliestStart: '2026-12-01',
    });
    expect(planRevision(rent, { ...termsOf(rent), amount: 25000, startDate: '2026-12-01' }, ctx).kind).toBe('saved');
  });

  it('keeping the start date of a version with recorded months is refused too', () => {
    const rent = recorded(create({ startDate: '2026-09-01' }), '2026-11');
    expect(planRevision(rent, { ...termsOf(rent), amount: 25000 }, ctx)).toMatchObject({
      kind: 'refused',
      earliestStart: '2026-12-01',
    });
  });

  it('changing only the start date to a later day moves the latest version', () => {
    const after = revise(create({ startDate: '2026-09-01' }), { startDate: '2026-10-01' });
    expect(shape(after)).toEqual([
      'v1 replaced 3500 2026-09-01→∞',
      'v2 latest 3500 2026-10-01→∞',
    ]);
    expect(after.group.startsOn).toBe('2026-10-01');
    expect(amountIn(after, 2026, 9)).toBeUndefined();
  });

  it('refuses to move the start of a version that already has recorded months (V4)', () => {
    const rent = recorded(create({ startDate: '2026-09-01', dayOfMonth: 5 }), '2026-10');
    expect(planRevision(rent, { ...termsOf(rent), startDate: '2026-12-01' }, ctx)).toEqual({
      kind: 'refused',
      reason: "This version already has recorded months, so its start date can't be moved.",
    });
    // A change of terms from that date is still a normal new version.
    expect(planRevision(rent, { ...termsOf(rent), amount: 25000, startDate: '2026-12-01' }, ctx).kind).toBe('saved');
  });

  it('moving a later version lets the version before it run until the day before', () => {
    let rent = create({ startDate: '2026-09-01' });
    rent = revise(rent, { amount: 3600, startDate: '2026-12-01' });
    const after = revise(rent, { startDate: '2027-01-01' });
    expect(shape(after)).toEqual([
      'v1 old 3500 2026-09-01→2026-12-31',
      'v2 replaced 3600 2026-12-01→∞',
      'v3 latest 3600 2027-01-01→∞',
    ]);
  });

  it('changing only the start date to an earlier day moves the rule earlier', () => {
    const after = revise(create({ startDate: '2026-11-07' }), { startDate: '2026-10-01' });
    expect(shape(after)).toEqual([
      'v1 replaced 3500 2026-11-07→∞',
      'v2 latest 3500 2026-10-01→∞',
    ]);
    expect(after.group.startsOn).toBe('2026-10-01');
  });

  it('a save with no changes is reported as unchanged (V5)', () => {
    const rule = create({ instrumentId: undefined });
    expect(planRevision(rule, termsOf(rule), ctx)).toEqual({ kind: 'unchanged' });
    // The form's empty instrument and a monthly rule's leftover month aren't changes.
    expect(planRevision(rule, { ...termsOf(rule), instrumentId: '', monthOfYear: 4 }, ctx)).toEqual({ kind: 'unchanged' });
  });

  it('refuses a change to name, type or sub-category (G2)', () => {
    const rule = create();
    for (const identity of [{ name: 'Fibre' }, { type: 'income' as const }, { subCategoryId: 'other' }]) {
      expect(planRevision(rule, { ...termsOf(rule), amount: 3400, ...identity }, ctx)).toEqual({
        kind: 'refused',
        reason: "Name, sub-category and type can't be changed. Add a new rule instead.",
      });
    }
    // Sending them unchanged is fine.
    expect(planRevision(rule, { ...termsOf(rule), amount: 3400, name: 'Broadband', type: 'expense', subCategoryId: 'internet' }, ctx).kind).toBe('saved');
  });

  it('refuses any change to a stopped rule (G3)', () => {
    const rule = create();
    const stopped = apply(rule, planStop(rule, ctx));
    expect(planRevision(stopped, { ...termsOf(stopped), amount: 3400 }, ctx)).toEqual({
      kind: 'refused',
      reason: "This rule is stopped and can't be changed.",
    });
  });

  it('refuses invalid terms (V8)', () => {
    const rule = create();
    expect(planRevision(rule, { ...termsOf(rule), amount: 0 }, ctx)).toEqual({
      kind: 'refused',
      reason: 'Enter an amount above ₹0.',
    });
  });

  it('numbers versions consecutively, keeps exactly one latest, and bumps the revision (V7, V9)', () => {
    let rule = create();
    const first = planRevision(rule, { ...termsOf(rule), amount: 3400 }, ctx);
    expect(first).toMatchObject({ kind: 'saved', change: { expectedRevision: 1, group: { revision: 2 } } });
    rule = revise(rule, { amount: 3400 });
    rule = revise(rule, { amount: 3300, startDate: '2027-01-01' });
    rule = revise(rule, { amount: 3200 });
    expect(rule.versions.map((v) => v.version)).toEqual([1, 2, 3, 4]);
    expect(rule.versions.filter((v) => v.state === 'latest')).toHaveLength(1);
    expect(rule.group.revision).toBe(4);
  });

  it('applied version ranges never overlap (V2)', () => {
    let rule = create({ startDate: '2026-09-01' });
    rule = revise(rule, { amount: 3600, startDate: '2026-12-01' });
    rule = revise(rule, { amount: 3700, startDate: '2027-02-01' });
    rule = revise(rule, { amount: 3800, startDate: '2026-12-15' });
    const applied = rule.versions.filter((v) => v.state !== 'replaced');
    for (let i = 1; i < applied.length; i++) {
      expect(applied[i - 1].endDate! < applied[i].startDate).toBe(true);
    }
  });
});

describe('occurrenceFor (M1–M3)', () => {
  it('a rule shows up in the month it starts', () => {
    expect(occurrenceFor(create({ dayOfMonth: 18 }), 2026, 11)?.date).toBe('2026-11-18');
  });

  it('a rule that starts after its due day still shows up in its first month, on the due day', () => {
    const gym = create({ dayOfMonth: 1 });
    expect(occurrenceFor(gym, 2026, 11)?.date).toBe('2026-11-01');
    expect(occurrenceFor(gym, 2026, 10)).toBeUndefined();
  });

  it.each([
    [5, 25, '2026-11-25'],
    [25, 5, '2026-11-05'],
  ])('moving the due day from %i to %i on 10 Nov gives November one occurrence, on %s', (from, to, date) => {
    let gym = create({ dayOfMonth: from, startDate: '2026-09-01' });
    gym = revise(gym, { dayOfMonth: to, startDate: '2026-11-10' });
    expect(occurrenceFor(gym, 2026, 11)?.date).toBe(date);
  });

  it('a change applies to the whole month it starts in', () => {
    let rent = create({ dayOfMonth: 5, startDate: '2026-09-01', amount: 24000 });
    rent = revise(rent, { amount: 25000, startDate: '2026-11-20' });
    expect(occurrenceFor(rent, 2026, 11)).toMatchObject({ date: '2026-11-05', version: { amount: 25000 } });
    expect(amountIn(rent, 2026, 10)).toBe(24000);
  });

  it('paused and stopped rules plan nothing, under any version', () => {
    let rent = create({ dayOfMonth: 5, startDate: '2026-01-01' });
    rent = revise(rent, { amount: 4000, startDate: '2026-06-01' });
    for (const stop of [planPause, planStop]) {
      const halted = apply(rent, stop(rent, ctx));
      expect(occurrenceFor(halted, 2026, 3)).toBeUndefined();
      expect(occurrenceFor(halted, 2026, 8)).toBeUndefined();
    }
  });

  it('stops after the end date', () => {
    const course = create({ dayOfMonth: 10, startDate: '2026-06-01', endDate: '2026-10-31' });
    expect(occurrenceFor(course, 2026, 10)?.date).toBe('2026-10-10');
    expect(occurrenceFor(course, 2026, 11)).toBeUndefined();
    const endsMidMonth = create({ dayOfMonth: 10, startDate: '2026-06-01', endDate: '2026-10-05' });
    expect(occurrenceFor(endsMidMonth, 2026, 10)).toBeUndefined();
  });

  it('a day past the month length falls on its last day', () => {
    const cleaning = create({ dayOfMonth: 31, startDate: '2026-09-01' });
    expect(occurrenceFor(cleaning, 2026, 11)?.date).toBe('2026-11-30');
    expect(occurrenceFor(cleaning, 2027, 2)?.date).toBe('2027-02-28');
  });

  it('quarterly and yearly rules fire only in their months', () => {
    const tax = create({ repeats: 'quarterly', monthOfYear: 1, dayOfMonth: 15, startDate: '2026-09-01' });
    expect([10, 11, 12, 1].map((m) => Boolean(occurrenceFor(tax, m < 9 ? 2027 : 2026, m)))).toEqual([true, false, false, true]);
    const cover = create({ repeats: 'yearly', monthOfYear: 1, dayOfMonth: 22, startDate: '2026-09-01' });
    expect(occurrenceFor(cover, 2027, 1)?.date).toBe('2027-01-22');
    expect(occurrenceFor(cover, 2026, 12)).toBeUndefined();
  });

  it('a replaced version never applies', () => {
    const after = revise(create(), { amount: 3400 });
    expect(occurrenceFor(after, 2026, 11)?.version.version).toBe(2);
  });
});

describe('versionInForceOn (V2)', () => {
  it('finds the applied version whose range holds the date', () => {
    let rule = create({ startDate: '2026-09-01' });
    rule = revise(rule, { amount: 3600, startDate: '2026-12-01' });
    expect(versionInForceOn(rule.versions, '2026-11-30')?.version).toBe(1);
    expect(versionInForceOn(rule.versions, '2026-12-01')?.version).toBe(2);
    expect(versionInForceOn(rule.versions, '2026-08-31')).toBeUndefined();
  });

  it('never returns a replaced version, and picks the newest if two hold the date', () => {
    const after = revise(create(), { amount: 3400 });
    expect(versionInForceOn(after.versions, '2026-11-07')?.version).toBe(2);
    const v1 = after.versions[0];
    const twin: RuleVersion = { ...v1, id: 'twin', version: 3, state: 'old' };
    expect(versionInForceOn([{ ...v1, state: 'old' }, twin], '2026-11-07')?.id).toBe('twin');
  });
});

describe('ruleStatus (G1)', () => {
  const base = create().group;
  const at = (group: Partial<RuleGroup>) => ruleStatus({ ...base, ...group }, '2026-11-07');

  it('is the stored status while the rule runs', () => {
    expect(at({ status: 'active' })).toBe('active');
    expect(at({ status: 'paused' })).toBe('paused');
  });

  it('is Inactive once the end date has passed, and Stopped wins over everything', () => {
    expect(at({ status: 'active', endsOn: '2026-11-06' })).toBe('inactive');
    expect(at({ status: 'paused', endsOn: '2026-11-06' })).toBe('inactive');
    expect(at({ status: 'active', endsOn: '2026-11-07' })).toBe('active');
    expect(at({ status: 'stopped', endsOn: '2026-11-06' })).toBe('stopped');
  });
});

describe('nextDueDate', () => {
  it('is the first occurrence on or after today whose month is not recorded', () => {
    const rent = create({ dayOfMonth: 5, startDate: '2026-09-01' });
    expect(nextDueDate(rent, '2026-11-02')).toBe('2026-11-05');
    expect(nextDueDate(recorded(rent, '2026-11'), '2026-11-02')).toBe('2026-12-05');
    expect(nextDueDate(rent, '2026-11-06')).toBe('2026-12-05');
  });

  it('is undefined for a paused rule or one that has ended', () => {
    const rent = create({ dayOfMonth: 5, startDate: '2026-09-01' });
    expect(nextDueDate(apply(rent, planPause(rent, ctx)), '2026-11-02')).toBeUndefined();
    expect(nextDueDate(create({ startDate: '2026-06-01', endDate: '2026-10-31' }), '2026-11-02')).toBeUndefined();
  });
});

describe('earliestStart (V4)', () => {
  it('is the first day of the month after the last recorded month', () => {
    const rule = create();
    expect(earliestStart(rule)).toBeUndefined();
    expect(earliestStart(recorded(rule, '2026-11', '2026-10'))).toBe('2026-12-01');
    expect(earliestStart(recorded(rule, '2026-12'))).toBe('2027-01-01');
  });
});

describe('status changes and delete (G1, G3, G4)', () => {
  it('pause, resume and stop change only the group status, never the versions', () => {
    const rule = create();
    const paused = planPause(rule, ctx);
    expect(paused).toMatchObject({ expectedRevision: 1, group: { status: 'paused', revision: 2 } });
    expect(paused.versions ?? []).toHaveLength(0);
    const resumed = planResume(apply(rule, paused), ctx);
    expect(resumed.group?.status).toBe('active');
    expect(planStop(rule, ctx).group?.status).toBe('stopped');
  });

  it('refuses transitions that make no sense', () => {
    const rule = create();
    const stopped = apply(rule, planStop(rule, ctx));
    expect(() => planResume(rule, ctx)).toThrow(RuleValidationError);
    expect(() => planPause(stopped, ctx)).toThrow(RuleValidationError);
    expect(() => planStop(stopped, ctx)).toThrow(RuleValidationError);
  });

  it('deletes a rule with nothing recorded, and refuses once a month is recorded', () => {
    const rule = create();
    expect(planDelete(rule)).toEqual({ expectedRevision: 1, deleteGroupId: rule.group.id });
    expect(() => planDelete(recorded(rule, '2026-11'))).toThrow(
      new RuleValidationError("This rule has recorded months, so it can't be deleted. Stop it instead."),
    );
  });
});

describe('skipped months (G3, M4)', () => {
  const rent = () => create({ name: 'Rent', amount: 24000, dayOfMonth: 5, startDate: '2026-09-01' });
  const on = (today: string): PlanContext => ({ ...ctx, today, now: `${today}T10:00:00.000Z` });
  const summary = (change: RuleChangeSet) =>
    (change.transactions ?? []).map((t) => `${t.occurrenceMonthKey} ${t.statusKind} ${t.plannedAmount}`).sort();

  it('completing a month skips the earlier months that fell due unpaid, under the version that applied', () => {
    const rule = rent();
    const change = planComplete(rule, '2026-11', {}, ctx);
    expect(summary(change)).toEqual(['2026-09 skipped 24000', '2026-10 skipped 24000', '2026-11 actual 24000']);
    const september = change.transactions!.find((t) => t.occurrenceMonthKey === '2026-09')!;
    expect(september).toMatchObject({
      title: 'Rent',
      date: '2026-09-05',
      monthKey: '2026-09',
      ruleId: rule.versions[0].id,
      ruleGroupId: rule.group.id,
    });
    expect(september.actualAmount).toBeUndefined();
    expect(september.instrumentId).toBeUndefined();
    expect(change).toMatchObject({ expectedRevision: 1, group: { revision: 2 } });
  });

  it('records the completed month with the rule amount as planned and the given details', () => {
    const change = planComplete(rent(), '2026-11', { actualAmount: 25000, date: '2026-11-07', notes: 'late' }, ctx);
    expect(change.transactions!.find((t) => t.statusKind === 'actual')).toMatchObject({
      plannedAmount: 24000,
      actualAmount: 25000,
      date: '2026-11-07',
      monthKey: '2026-11',
      occurrenceMonthKey: '2026-11',
      notes: 'late',
    });
  });

  it('a rule month can be paid with several instruments; the rule’s default instrument stays planned', () => {
    const rule = create({ name: 'Rent', amount: 24000, dayOfMonth: 5, startDate: '2026-11-01', instrumentId: 'regalia' });
    const change = planComplete(rule, '2026-11', { payments: [{ instrumentId: 'hdfc', amount: 20000 }, { instrumentId: 'gpay', amount: 4000 }] }, ctx);
    expect(change.transactions![0]).toMatchObject({
      statusKind: 'actual',
      plannedAmount: 24000,
      actualAmount: 24000,
      instrumentId: 'regalia',
      payments: [{ instrumentId: 'hdfc', amount: 20000 }, { instrumentId: 'gpay', amount: 4000 }],
    });
    expect(() => planComplete(rule, '2026-11', { payments: [{ instrumentId: 'hdfc', amount: 0 }] }, ctx)).toThrow(
      new PaymentValidationError('Each payment needs an amount above ₹0.'),
    );
  });

  it('paying ahead never skips a month that is not due yet', () => {
    expect(summary(planComplete(rent(), '2026-12', {}, ctx))).toEqual([
      '2026-09 skipped 24000',
      '2026-10 skipped 24000',
      '2026-12 actual 24000',
    ]);
  });

  it('a month left unpaid after paying ahead is skipped by the next completion', () => {
    const paidAhead = recorded(rent(), '2026-09', '2026-10', '2027-01');
    expect(summary(planComplete(paidAhead, '2026-12', {}, on('2026-12-10')))).toEqual([
      '2026-11 skipped 24000',
      '2026-12 actual 24000',
    ]);
  });

  it('a month due today is not skipped yet', () => {
    const rule = recorded(rent(), '2026-09', '2026-10');
    expect(summary(planComplete(rule, '2026-12', {}, on('2026-11-05')))).toEqual(['2026-12 actual 24000']);
  });

  it('each skipped month is linked to the version that applied that month', () => {
    let rule = rent();
    rule = revise(rule, { amount: 25000, startDate: '2026-12-01' });
    const change = planComplete(rule, '2027-01', {}, on('2027-01-10'));
    expect(summary(change)).toEqual([
      '2026-09 skipped 24000',
      '2026-10 skipped 24000',
      '2026-11 skipped 24000',
      '2026-12 skipped 25000',
      '2027-01 actual 25000',
    ]);
    const december = change.transactions!.find((t) => t.occurrenceMonthKey === '2026-12')!;
    expect(december.ruleId).toBe(rule.versions[1].id);
  });

  it('skipping by hand skips only that month, even a future one', () => {
    expect(summary(planSkip(rent(), '2026-12', ctx))).toEqual(['2026-12 skipped 24000']);
  });

  it('refuses to complete or skip a month that already has an entry, or has nothing planned', () => {
    const rule = recorded(rent(), '2026-11');
    expect(() => planComplete(rule, '2026-11', {}, ctx)).toThrow(new RuleValidationError('This month of the rule is already recorded'));
    expect(() => planSkip(rule, '2026-11', ctx)).toThrow(RuleValidationError);
    expect(() => planComplete(rule, '2026-08', {}, ctx)).toThrow(new RuleValidationError('This month has nothing planned for the rule'));
  });

  it('pausing and stopping first skip every month that fell due unpaid', () => {
    for (const plan of [planPause, planStop]) {
      const change = plan(rent(), ctx);
      expect(summary(change)).toEqual(['2026-09 skipped 24000', '2026-10 skipped 24000']);
    }
  });

  it('resuming skips the months that fell due while the rule was paused', () => {
    const rule = rent();
    const paused = recorded(apply(rule, planPause(rule, ctx)), '2026-09', '2026-10');
    const change = planResume(paused, on('2026-12-10'));
    expect(change.group?.status).toBe('active');
    expect(summary(change)).toEqual(['2026-11 skipped 24000', '2026-12 skipped 24000']);
  });

  it('missed months follow the schedule: a quarterly rule misses only its own months', () => {
    const tax = create({ repeats: 'quarterly', monthOfYear: 1, dayOfMonth: 15, startDate: '2026-01-01' });
    expect(missedMonths(tax, '2026-11-02').map((m) => m.monthKey)).toEqual(['2026-01', '2026-04', '2026-07', '2026-10']);
  });
});
