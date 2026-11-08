import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RuleValidationError } from '../domain/rules';
import type { RuleSummary } from '../models/RecurringRule';
import { ruleRepository } from '../repositories';
import { seedMasterData, setUpTestDatabase } from '../test/dbTestUtils';
import { OccurrenceService } from './OccurrenceService';
import { RuleEngineService } from './RuleEngineService';
import { RuleService, type CreateRuleInput } from './RuleService';

setUpTestDatabase();

let rent: CreateRuleInput;

beforeEach(async () => {
  vi.useRealTimers();
  const { leaf } = await seedMasterData();
  rent = {
    name: 'Rent',
    type: 'expense',
    subCategoryId: leaf('House Rent'),
    amount: 24000,
    repeats: 'monthly',
    dayOfMonth: 5,
    startDate: '2026-09-01',
  };
});

async function summary(groupId: string): Promise<RuleSummary> {
  return (await RuleService.list()).find((r) => r.group.id === groupId)!;
}

async function complete(groupId: string, year: number, month: number): Promise<void> {
  const [occurrence] = (await RuleEngineService.getPlannedForMonth(year, month)).filter((t) => t.ruleGroupId === groupId);
  await OccurrenceService.complete(occurrence, {});
}

describe('RuleService', () => {
  it('creates a rule as an active group with v1', async () => {
    const group = await RuleService.create(rent);
    const listed = await summary(group.id);
    expect(listed.status).toBe('active');
    expect(listed.latest).toMatchObject({ version: 1, amount: 24000, startDate: '2026-09-01' });
  });

  it('refuses a sub-category that does not exist', async () => {
    await expect(RuleService.create({ ...rent, subCategoryId: 'nope' })).rejects.toBeInstanceOf(RuleValidationError);
  });

  it('keeping the start date corrects the version; the old one shows as replaced', async () => {
    const group = await RuleService.create(rent);
    const outcome = await RuleService.revise(group.id, { ...rent, amount: 24500 });
    expect(outcome).toMatchObject({ kind: 'saved', version: { version: 2, state: 'latest', startDate: '2026-09-01' } });
    const { versions } = await RuleService.get(group.id);
    expect(versions.map((v) => v.state)).toEqual(['replaced', 'latest']);
  });

  it('a later start date starts a new version and ends the previous one the day before', async () => {
    const group = await RuleService.create(rent);
    await RuleService.revise(group.id, { ...rent, amount: 25000, startDate: '2026-12-01' });
    const { versions } = await RuleService.get(group.id);
    expect(versions.map((v) => [v.version, v.state, v.endDate])).toEqual([
      [1, 'old', '2026-11-30'],
      [2, 'latest', undefined],
    ]);
  });

  it('refuses a start date in a recorded month and reports the earliest allowed date', async () => {
    const group = await RuleService.create(rent);
    await complete(group.id, 2026, 11);
    const snapshot = await RuleService.get(group.id);
    // Completing November also records the unpaid September and October as skipped.
    expect(snapshot.recordedMonths).toEqual(['2026-09', '2026-10', '2026-11']);
    const outcome = await RuleService.revise(group.id, { ...rent, amount: 25000, startDate: '2026-11-01' });
    expect(outcome).toEqual({ kind: 'refused', reason: 'Choose a start date on or after 01 Dec 2026.', earliestStart: '2026-12-01' });
    expect((await RuleService.get(group.id)).versions).toHaveLength(1);
  });

  it('a save with no changes writes nothing', async () => {
    const group = await RuleService.create(rent);
    expect(await RuleService.revise(group.id, rent)).toEqual({ kind: 'unchanged' });
    expect((await RuleService.get(group.id)).group.revision).toBe(1);
  });

  it('pause and resume change the status only — no version is created', async () => {
    const group = await RuleService.create(rent);
    await RuleService.pause(group.id);
    expect((await summary(group.id)).status).toBe('paused');
    await RuleService.resume(group.id);
    const listed = await summary(group.id);
    expect(listed.status).toBe('active');
    expect((await RuleService.get(group.id)).versions).toHaveLength(1);
  });

  it('a new version keeps the rule’s status', async () => {
    const group = await RuleService.create(rent);
    await RuleService.pause(group.id);
    await RuleService.revise(group.id, { ...rent, amount: 25000, startDate: '2026-12-01' });
    expect((await summary(group.id)).status).toBe('paused');
  });

  it('a stopped rule is read-only', async () => {
    const group = await RuleService.create(rent);
    await RuleService.stop(group.id);
    expect((await summary(group.id)).status).toBe('stopped');
    expect(await RuleService.revise(group.id, { ...rent, amount: 25000 })).toMatchObject({ kind: 'refused' });
    await expect(RuleService.resume(group.id)).rejects.toBeInstanceOf(RuleValidationError);
  });

  it('deletes a rule with nothing recorded, and refuses once a month is recorded', async () => {
    const gone = await RuleService.create(rent);
    await RuleService.delete(gone.id);
    expect(await RuleService.list()).toEqual([]);

    const kept = await RuleService.create(rent);
    await complete(kept.id, 2026, 10);
    await expect(RuleService.delete(kept.id)).rejects.toThrow("This rule has recorded months, so it can't be deleted. Stop it instead.");
  });

  it('list() shows a rule past its end date as inactive without writing anything', async () => {
    const group = await RuleService.create({ ...rent, startDate: '2026-06-01', endDate: '2026-10-31' });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-07T10:00:00'));
    expect((await summary(group.id)).status).toBe('inactive');
    vi.useRealTimers();
    expect((await ruleRepository.getGroup(group.id))?.revision).toBe(1);
  });

  it('list() returns one summary per rule — its latest version only', async () => {
    const group = await RuleService.create(rent);
    await RuleService.revise(group.id, { ...rent, amount: 25000, startDate: '2026-12-01' });
    const rules = await RuleService.list();
    expect(rules).toHaveLength(1);
    expect(rules[0].latest.version).toBe(2);
  });
});
