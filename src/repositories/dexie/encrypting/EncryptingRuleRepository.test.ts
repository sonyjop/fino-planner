import { describe, expect, it } from 'vitest';
import { planCreate, planRevision, type PlanContext } from '../../../domain/rules';
import type { RuleSnapshot } from '../../../models/RecurringRule';
import { setUpTestDatabase } from '../../../test/dbTestUtils';
import { ruleRepository, transactionRepository } from '../..';
import type { Transaction } from '../../../models/Transaction';
import { RuleConflictError } from '../../interfaces/RuleRepository';
import { db } from '../db';

setUpTestDatabase();

const ctx: PlanContext = { now: '2026-11-07T10:00:00.000Z', today: '2026-11-07', newId: () => crypto.randomUUID() };

async function createRule(): Promise<RuleSnapshot> {
  const change = planCreate(
    { name: 'Rent', type: 'expense', subCategoryId: 'rent', amount: 24000, repeats: 'monthly', dayOfMonth: 5, startDate: '2026-09-01' },
    ctx,
  );
  await ruleRepository.commit(change);
  return snapshot(change.group!.id);
}

async function snapshot(groupId: string): Promise<RuleSnapshot> {
  const group = (await ruleRepository.getGroup(groupId))!;
  return { group, versions: await ruleRepository.getVersions(groupId), recordedMonths: [] };
}

function revision(rule: RuleSnapshot, amount: number, startDate: string) {
  const latest = rule.versions.find((v) => v.state === 'latest')!;
  const plan = planRevision(rule, { ...latest, amount, startDate }, ctx);
  if (plan.kind !== 'saved') throw new Error(plan.kind);
  return plan.change;
}

describe('EncryptingRuleRepository', () => {
  it('commits a new rule and reads it back decrypted', async () => {
    const rule = await createRule();
    expect(rule.group).toMatchObject({ name: 'Rent', type: 'expense', status: 'active', revision: 1, startsOn: '2026-09-01' });
    expect(rule.versions).toHaveLength(1);
    expect(rule.versions[0]).toMatchObject({ version: 1, state: 'latest', amount: 24000, dayOfMonth: 5, repeats: 'monthly' });
    expect(await ruleRepository.getVersion(rule.versions[0].id)).toEqual(rule.versions[0]);
    expect(await ruleRepository.getGroups()).toEqual([rule.group]);
  });

  it('keeps the name and amounts out of the clear columns (architecture.md §8.1)', async () => {
    const rule = await createRule();
    const storedGroup = await db.ruleGroups.get(rule.group.id);
    const storedVersion = await db.ruleVersions.get(rule.versions[0].id);
    expect(JSON.stringify(storedGroup)).not.toContain('Rent');
    expect(storedVersion).not.toHaveProperty('amount');
    expect(storedGroup).toMatchObject({ status: 'active', revision: 1, subCategoryId: 'rent' });
    expect(storedVersion).toMatchObject({ version: 1, state: 'latest', startDate: '2026-09-01' });
  });

  it('lists a rule’s versions in version order, even when they share a start date', async () => {
    let rule = await createRule();
    for (const amount of [24100, 24200, 24300]) {
      await ruleRepository.commit(revision(rule, amount, '2026-09-01'));
      rule = await snapshot(rule.group.id);
    }
    expect(rule.versions.map((v) => v.version)).toEqual([1, 2, 3, 4]);
    expect((await ruleRepository.getAllVersions()).length).toBe(4);
  });

  it('refuses a second save made from the same revision, writing nothing (V9)', async () => {
    const rule = await createRule();
    const first = revision(rule, 25000, '2026-12-01');
    const second = revision(rule, 26000, '2027-01-01');

    await ruleRepository.commit(first);
    await expect(ruleRepository.commit(second)).rejects.toBeInstanceOf(RuleConflictError);

    const after = await snapshot(rule.group.id);
    expect(after.group.revision).toBe(2);
    expect(after.versions.map((v) => v.amount)).toEqual([24000, 25000]);
  });

  it('writes a rule’s transactions in the same commit, and none when the commit is refused', async () => {
    const rule = await createRule();
    const skipped = (month: string): Transaction => ({
      id: `skip-${month}`,
      title: 'Rent',
      plannedAmount: 24000,
      type: 'expense',
      subCategoryId: 'rent',
      date: `${month}-05`,
      statusKind: 'skipped',
      ruleId: rule.versions[0].id,
      ruleGroupId: rule.group.id,
      occurrenceMonthKey: month,
      monthKey: month,
      year: 2026,
      createdAt: ctx.now,
      updatedAt: ctx.now,
    });
    const bump = { ...rule.group, revision: 2 };

    await ruleRepository.commit({ expectedRevision: 1, group: bump, transactions: [skipped('2026-09')] });
    await expect(
      ruleRepository.commit({ expectedRevision: 1, group: bump, transactions: [skipped('2026-10')] }),
    ).rejects.toBeInstanceOf(RuleConflictError);

    const stored = await transactionRepository.getByRuleGroupId(rule.group.id);
    expect(stored.map((t) => [t.occurrenceMonthKey, t.statusKind, t.title])).toEqual([['2026-09', 'skipped', 'Rent']]);
  });

  it('refuses to create a rule over an existing one', async () => {
    const rule = await createRule();
    await expect(
      ruleRepository.commit({ group: { ...rule.group, revision: 1 }, versions: [] }),
    ).rejects.toBeInstanceOf(RuleConflictError);
  });

  it('deletes a rule with all its versions, leaving other rules alone', async () => {
    const keep = await createRule();
    const gone = await createRule();
    await ruleRepository.commit(revision(gone, 25000, '2026-12-01'));

    await ruleRepository.commit({ expectedRevision: 2, deleteGroupId: gone.group.id });

    expect(await ruleRepository.getGroup(gone.group.id)).toBeUndefined();
    expect(await ruleRepository.getVersions(gone.group.id)).toEqual([]);
    expect(await ruleRepository.getVersions(keep.group.id)).toHaveLength(1);
  });
});
