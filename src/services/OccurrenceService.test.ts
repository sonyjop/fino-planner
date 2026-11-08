import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../models/Transaction';
import { transactionRepository } from '../repositories';
import { seedMasterData, setUpTestDatabase } from '../test/dbTestUtils';
import { OccurrenceService } from './OccurrenceService';
import { RuleEngineService } from './RuleEngineService';
import { RuleService, type CreateRuleInput } from './RuleService';
import { TransactionService } from './TransactionService';

setUpTestDatabase();

let rent: CreateRuleInput;

beforeEach(async () => {
  const { leaf } = await seedMasterData();
  rent = { name: 'Rent', type: 'expense', subCategoryId: leaf('House Rent'), amount: 24000, repeats: 'monthly', dayOfMonth: 5, startDate: '2026-09-01' };
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-02T10:00:00'));
});

afterEach(() => {
  vi.useRealTimers();
});

async function occurrence(groupId: string, year: number, month: number): Promise<Transaction> {
  return (await RuleEngineService.getPlannedForMonth(year, month)).find((t) => t.ruleGroupId === groupId)!;
}

async function entries(groupId: string): Promise<string[]> {
  return (await transactionRepository.getByRuleGroupId(groupId)).map((t) => `${t.occurrenceMonthKey} ${t.statusKind}`).sort();
}

describe('OccurrenceService', () => {
  it('completing a month records it and skips the earlier months that fell due unpaid', async () => {
    const rule = await RuleService.create(rent);
    await OccurrenceService.complete(await occurrence(rule.id, 2026, 11), {});
    expect(await entries(rule.id)).toEqual(['2026-09 skipped', '2026-10 skipped', '2026-11 actual']);
  });

  it('a skipped month keeps the version that applied then', async () => {
    const rule = await RuleService.create(rent);
    const v1 = (await RuleService.get(rule.id)).versions[0];
    await OccurrenceService.complete(await occurrence(rule.id, 2026, 11), {});
    await RuleService.revise(rule.id, { ...rent, amount: 25000, startDate: '2026-12-01' });
    const september = (await transactionRepository.getByRuleGroupId(rule.id)).find((t) => t.occurrenceMonthKey === '2026-09')!;
    expect(september).toMatchObject({ statusKind: 'skipped', ruleId: v1.id, plannedAmount: 24000 });
  });

  it('skipping by hand records only that month, and undoing it plans the month again', async () => {
    const rule = await RuleService.create(rent);
    const skipped = await OccurrenceService.skip(await occurrence(rule.id, 2026, 12));
    expect(await entries(rule.id)).toEqual(['2026-12 skipped']);

    await TransactionService.delete(skipped.id);
    const [back] = await TransactionService.getForMonth(2026, 12);
    expect(back).toMatchObject({ statusKind: 'planned', ruleGroupId: rule.id });
  });

  it('refuses to complete or skip a month that already has an entry, writing nothing more', async () => {
    const rule = await RuleService.create(rent);
    const november = await occurrence(rule.id, 2026, 11);
    await OccurrenceService.complete(november, {});
    await expect(OccurrenceService.complete(november, {})).rejects.toThrow('This month of the rule is already recorded');
    await expect(OccurrenceService.skip(november)).rejects.toThrow('This month of the rule is already recorded');
    expect(await entries(rule.id)).toHaveLength(3);
  });

  it('a skipped month shows in its own month as skipped', async () => {
    const rule = await RuleService.create(rent);
    await OccurrenceService.complete(await occurrence(rule.id, 2026, 11), {});
    const october = await TransactionService.getForMonth(2026, 10);
    expect(october.map((t) => [t.statusKind, t.plannedAmount])).toEqual([['skipped', 24000]]);
  });

  it('every instrument that paid a rule month counts as used', async () => {
    const { instrument } = await seedMasterData();
    const gpay = await instrument('UPI', 'GPay');
    const rule = await RuleService.create(rent);
    await OccurrenceService.complete(await occurrence(rule.id, 2026, 11), {
      payments: [{ amount: 20000 }, { instrumentId: gpay, amount: 4000 }],
    });
    const { MetadataService } = await import('./MetadataService');
    expect(await MetadataService.removeItem(gpay)).toBe('archived');
  });

  it('only completes rule occurrences', async () => {
    const adhoc = await TransactionService.create({ title: 'Gift', plannedAmount: 500, type: 'expense', subCategoryId: rent.subCategoryId });
    await expect(OccurrenceService.complete(adhoc, {})).rejects.toThrow('Only a rule occurrence can be completed here');
    await expect(OccurrenceService.skip(adhoc)).rejects.toThrow('Only a rule occurrence can be completed here');
  });
});

describe('pause, stop and resume record missed months (G3)', () => {
  it('pausing skips the months that fell due unpaid; resuming later skips the ones missed meanwhile', async () => {
    const rule = await RuleService.create(rent);
    await RuleService.pause(rule.id);
    expect(await entries(rule.id)).toEqual(['2026-09 skipped', '2026-10 skipped']);

    vi.setSystemTime(new Date('2026-12-10T10:00:00'));
    await RuleService.resume(rule.id);
    expect(await entries(rule.id)).toEqual(['2026-09 skipped', '2026-10 skipped', '2026-11 skipped', '2026-12 skipped']);
    expect((await occurrence(rule.id, 2027, 1)).statusKind).toBe('planned');
  });

  it('stopping skips the months that fell due unpaid', async () => {
    const rule = await RuleService.create(rent);
    await RuleService.stop(rule.id);
    expect(await entries(rule.id)).toEqual(['2026-09 skipped', '2026-10 skipped']);
  });

  it('skipped months count as recorded: the rule can no longer be deleted, and changes start after them', async () => {
    const rule = await RuleService.create(rent);
    await OccurrenceService.skip(await occurrence(rule.id, 2026, 12));
    await expect(RuleService.delete(rule.id)).rejects.toThrow("This rule has recorded months, so it can't be deleted. Stop it instead.");
    expect(await RuleService.revise(rule.id, { ...rent, amount: 25000, startDate: '2026-12-01' })).toMatchObject({
      kind: 'refused',
      earliestStart: '2027-01-01',
    });
  });
});
