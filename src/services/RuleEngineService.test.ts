import { beforeEach, describe, expect, it } from 'vitest';
import type { RuleGroup, RuleVersion } from '../models/RecurringRule';
import type { Transaction } from '../models/Transaction';
import { seedMasterData, setUpTestDatabase } from '../test/dbTestUtils';
import { computeVirtualPlannedTransactions, mergeStoredWithVirtual, RuleEngineService } from './RuleEngineService';
import { OccurrenceService } from './OccurrenceService';
import { RuleService, type CreateRuleInput } from './RuleService';

setUpTestDatabase();

const now = '2026-01-01T00:00:00.000Z';

function group(overrides: Partial<RuleGroup> = {}): RuleGroup {
  return {
    id: 'g1',
    name: 'Rent',
    type: 'expense',
    subCategoryId: 'cat-housing',
    status: 'active',
    startsOn: '2026-01-01',
    revision: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function version(overrides: Partial<RuleVersion> = {}): RuleVersion {
  return {
    id: 'v1',
    ruleGroupId: 'g1',
    version: 1,
    state: 'latest',
    startDate: '2026-01-01',
    amount: 24000,
    repeats: 'monthly',
    dayOfMonth: 5,
    createdAt: now,
    ...overrides,
  };
}

describe('computeVirtualPlannedTransactions (pure — no persistence at all)', () => {
  it('produces one planned occurrence for an active monthly rule, carrying the group and version', () => {
    const [occurrence, ...rest] = computeVirtualPlannedTransactions([group()], [version({ instrumentId: 'card' })], 2026, 3);
    expect(rest).toEqual([]);
    expect(occurrence).toMatchObject({
      id: 'virtual:v1:2026-03',
      title: 'Rent',
      type: 'expense',
      subCategoryId: 'cat-housing',
      plannedAmount: 24000,
      instrumentId: 'card',
      date: '2026-03-05',
      statusKind: 'planned',
      ruleId: 'v1',
      ruleGroupId: 'g1',
      occurrenceMonthKey: '2026-03',
      monthKey: '2026-03',
      year: 2026,
    });
  });

  it('produces nothing for a paused or stopped group', () => {
    expect(computeVirtualPlannedTransactions([group({ status: 'paused' })], [version()], 2026, 3)).toEqual([]);
    expect(computeVirtualPlannedTransactions([group({ status: 'stopped' })], [version()], 2026, 3)).toEqual([]);
  });

  it('is idempotent — calling it twice for the same month gives the same single result', () => {
    const first = computeVirtualPlannedTransactions([group()], [version()], 2026, 3);
    const second = computeVirtualPlannedTransactions([group()], [version()], 2026, 3);
    expect(second.map((t) => t.id)).toEqual(first.map((t) => t.id));
  });

  it('uses the version in force for each month, never both', () => {
    const versions = [
      version({ state: 'old', endDate: '2026-05-31' }),
      version({ id: 'v2', version: 2, startDate: '2026-06-01', amount: 25000 }),
    ];
    expect(computeVirtualPlannedTransactions([group()], versions, 2026, 5).map((t) => t.plannedAmount)).toEqual([24000]);
    expect(computeVirtualPlannedTransactions([group()], versions, 2026, 6).map((t) => t.plannedAmount)).toEqual([25000]);
  });

  it('ignores versions of other groups', () => {
    const other = group({ id: 'g2', name: 'Gym' });
    const occurrences = computeVirtualPlannedTransactions([group(), other], [version(), version({ id: 'v9', ruleGroupId: 'g2', amount: 1500 })], 2026, 3);
    expect(occurrences.map((t) => [t.title, t.plannedAmount])).toEqual([
      ['Rent', 24000],
      ['Gym', 1500],
    ]);
  });
});

describe('mergeStoredWithVirtual (pure — claims by occurrence identity)', () => {
  const march = computeVirtualPlannedTransactions([group()], [version()], 2026, 3);
  const april = computeVirtualPlannedTransactions([group()], [version()], 2026, 4);

  function completed(occurrence: Transaction, date: string): Transaction {
    return { ...occurrence, id: `tx-${date}`, statusKind: 'actual', date, monthKey: date.slice(0, 7) };
  }

  it('a completed occurrence moved into April claims March, not April', () => {
    const moved = completed(march[0], '2026-04-02');
    expect(moved.occurrenceMonthKey).toBe('2026-03');

    expect(mergeStoredWithVirtual([], march, [moved])).toEqual([]);
    expect(mergeStoredWithVirtual([moved], april, [])).toEqual([moved, april[0]]);
  });

  it("the moved row and April's own completed occurrence leave no virtual in April", () => {
    const moved = completed(march[0], '2026-04-02');
    const own = completed(april[0], '2026-04-05');
    expect(mergeStoredWithVirtual([moved, own], april, [own])).toEqual([moved, own]);
  });
});

describe('RuleEngineService.getExecutionInfo', () => {
  let rent: CreateRuleInput;

  beforeEach(async () => {
    const { leaf } = await seedMasterData();
    rent = { name: 'Rent', type: 'expense', subCategoryId: leaf('House Rent'), amount: 24000, repeats: 'monthly', dayOfMonth: 5, startDate: '2026-09-01' };
  });

  it('lastExecutedDate is undefined until a month is completed', async () => {
    const created = await RuleService.create(rent);
    expect((await RuleEngineService.getExecutionInfo(created.id)).lastExecutedDate).toBeUndefined();
  });

  it('lastExecutedDate is the newest completed date of the rule', async () => {
    const created = await RuleService.create(rent);
    const [october] = (await RuleEngineService.getPlannedForMonth(2026, 10)).filter((t) => t.ruleGroupId === created.id);
    await OccurrenceService.complete(october, {});
    expect((await RuleEngineService.getExecutionInfo(created.id)).lastExecutedDate).toBe('2026-10-05');
  });

  it('nextDueDate is undefined for a paused rule', async () => {
    const created = await RuleService.create(rent);
    await RuleService.pause(created.id);
    expect((await RuleEngineService.getExecutionInfo(created.id)).nextDueDate).toBeUndefined();
  });
});
