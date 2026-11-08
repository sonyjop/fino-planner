import { beforeEach, describe, expect, it } from 'vitest';
import { PaymentValidationError } from '../domain/payments';
import type { Transaction } from '../models/Transaction';
import { db } from '../repositories/dexie/db';
import { seedMasterData, setUpTestDatabase } from '../test/dbTestUtils';
import { MetadataService } from './MetadataService';
import { OccurrenceService } from './OccurrenceService';
import { RuleService, type CreateRuleInput } from './RuleService';
import { TransactionService } from './TransactionService';

setUpTestDatabase();

let master: Awaited<ReturnType<typeof seedMasterData>>;
let rent: CreateRuleInput;

beforeEach(async () => {
  master = await seedMasterData();
  rent = {
    name: 'Rent',
    type: 'expense',
    subCategoryId: master.leaf('House Rent'),
    amount: 24000,
    repeats: 'monthly',
    dayOfMonth: 5,
    startDate: '2026-09-01',
  };
});

describe('TransactionService', () => {
  it('defaults to planned status on create', async () => {
    const tx = await TransactionService.create({
      title: 'Grocery',
      plannedAmount: 500,
      type: 'expense',
      subCategoryId: 'cat',
    });
    expect(tx.statusKind).toBe('planned');
  });

  it('can be created directly as already-completed (basic-usecases.txt Cashflow #7)', async () => {
    const tx = await TransactionService.create({
      title: 'Grocery',
      plannedAmount: 500,
      type: 'expense',
      subCategoryId: 'cat',
      statusKind: 'actual',
    });
    expect(tx.statusKind).toBe('actual');
  });

  it('status is bidirectional — actual can move back to planned', async () => {
    const created = await TransactionService.create({
      title: 'Grocery',
      plannedAmount: 500,
      type: 'expense',
      subCategoryId: 'cat',
      statusKind: 'actual',
    });
    const undone = await TransactionService.update(created.id, { statusKind: 'planned' });
    expect(undone.statusKind).toBe('planned');
  });

  it('editing the date moves the transaction to a different month bucket', async () => {
    const created = await TransactionService.create({
      title: 'Grocery',
      plannedAmount: 500,
      type: 'expense',
      subCategoryId: 'cat',
      date: '2026-09-15',
    });
    expect(created.monthKey).toBe('2026-09');

    const moved = await TransactionService.update(created.id, { date: '2026-10-01' });
    expect(moved.monthKey).toBe('2026-10');
    expect(moved.year).toBe(2026);
  });

  describe('getForMonth — merging stored transactions with computed virtual planned ones', () => {
    it('includes a virtual planned occurrence for an active rule with nothing stored yet', async () => {
      await RuleService.create(rent);
      const month = await TransactionService.getForMonth(2026, 10);
      expect(month).toHaveLength(1);
      expect(month[0].id).toMatch(/^virtual:/);
      expect(month[0].statusKind).toBe('planned');
    });

    it('shows the real completed transaction instead of a virtual one once completed', async () => {
      await RuleService.create(rent);
      const [virtual] = await TransactionService.getForMonth(2026, 10);
      await OccurrenceService.complete(virtual, {});

      const month = await TransactionService.getForMonth(2026, 10);
      expect(month).toHaveLength(1); // not two — the virtual one is suppressed
      expect(month[0].statusKind).toBe('actual');
      expect(month[0].id).not.toMatch(/^virtual:/);
    });

    it('an adhoc (non-rule) planned transaction is stored and shown alongside any virtual ones', async () => {
      await RuleService.create(rent);
      await TransactionService.create({
        title: 'One-off gift',
        plannedAmount: 500,
        type: 'expense',
        subCategoryId: 'cat-lifestyle',
        date: '2026-10-12',
      });

      const month = await TransactionService.getForMonth(2026, 10);
      expect(month).toHaveLength(2);
    });

    it('repeated calls never accumulate duplicates, since nothing is written for planned items', async () => {
      await RuleService.create(rent);
      await TransactionService.getForMonth(2026, 10);
      const second = await TransactionService.getForMonth(2026, 10);
      expect(second).toHaveLength(1);
    });
  });

  describe('planned and actual amounts (transactions.feature)', () => {
    const base = { title: 'Grocery', type: 'expense' as const, subCategoryId: 'cat', date: '2026-10-10' };

    it('a planned entry records the entered value as planned, with no actual', async () => {
      const tx = await TransactionService.create({ ...base, plannedAmount: 5000 });
      expect(tx.plannedAmount).toBe(5000);
      expect(tx.actualAmount).toBeUndefined();
    });

    it('created directly as completed records planned = 0 and actual = the entered value', async () => {
      const tx = await TransactionService.create({ ...base, statusKind: 'actual', plannedAmount: 3000, actualAmount: 3000 });
      expect(tx.plannedAmount).toBe(0);
      expect(tx.actualAmount).toBe(3000);
    });

    it('completing a planned entry keeps planned and defaults actual to it', async () => {
      const created = await TransactionService.create({ ...base, plannedAmount: 1000 });
      const completed = await TransactionService.update(created.id, { statusKind: 'actual' });
      expect(completed.plannedAmount).toBe(1000);
      expect(completed.actualAmount).toBe(1000);
    });

    it('completing with a different actual keeps planned untouched', async () => {
      const created = await TransactionService.create({ ...base, plannedAmount: 1000 });
      const completed = await TransactionService.update(created.id, { statusKind: 'actual', actualAmount: 800 });
      expect(completed.plannedAmount).toBe(1000);
      expect(completed.actualAmount).toBe(800);
    });

    it('completing a rule occurrence keeps the rule amount as planned', async () => {
      await RuleService.create(rent);
      const [virtual] = await TransactionService.getForMonth(2026, 10);
      const tx = await OccurrenceService.complete(virtual, { actualAmount: 25000 });
      expect(tx.plannedAmount).toBe(24000);
      expect(tx.actualAmount).toBe(25000);
      expect(tx).toMatchObject({ statusKind: 'actual', ruleId: virtual.ruleId, ruleGroupId: virtual.ruleGroupId, occurrenceMonthKey: '2026-10' });
    });

    it('a new entry is always one-off: creating it never links it to a rule', async () => {
      const tx = await TransactionService.create({ ...base, plannedAmount: 500 });
      expect(tx.ruleId).toBeUndefined();
      expect(tx.ruleGroupId).toBeUndefined();
      expect(tx.occurrenceMonthKey).toBeUndefined();
    });

    it('undo clears actual and leaves planned as it was — 0 for a direct completion', async () => {
      const direct = await TransactionService.create({ ...base, statusKind: 'actual', actualAmount: 2000 });
      const undone = await TransactionService.update(direct.id, { statusKind: 'planned' });
      expect(undone.plannedAmount).toBe(0);
      expect(undone.actualAmount).toBeUndefined();
    });

    it('rule-derived virtual occurrences carry the rule amount as planned', async () => {
      await RuleService.create(rent);
      const [virtual] = await TransactionService.getForMonth(2026, 10);
      expect(virtual.plannedAmount).toBe(24000);
      expect(virtual.actualAmount).toBeUndefined();
    });
  });

  describe('leaf-only master data (master-data.feature)', () => {
    it('stores only the sub-category and instrument ids', async () => {
      const tx = await TransactionService.create({
        title: 'Rent', plannedAmount: 24000, type: 'expense', subCategoryId: 'house-rent', instrumentId: 'regalia',
      });
      const [stored] = await TransactionService.getForMonth(tx.year, Number(tx.monthKey.slice(5)));
      expect(stored.subCategoryId).toBe('house-rent');
      expect(stored.instrumentId).toBe('regalia');
      expect(Object.keys(stored)).not.toContain('categoryId');
      expect(Object.keys(stored)).not.toContain('statusLabelId');
    });

    it("a rule's instrument is pre-filled on its occurrence, and changing it on completion leaves the rule alone", async () => {
      const regalia = await master.instrument('Credit Card', 'Regalia');
      const amex = await master.instrument('Credit Card', 'Amex');
      await RuleService.create({ ...rent, instrumentId: regalia });
      const [virtual] = await TransactionService.getForMonth(2026, 10);
      expect(virtual.instrumentId).toBe(regalia);

      await OccurrenceService.complete(virtual, { instrumentId: amex });
      const [completed] = await TransactionService.getForMonth(2026, 10);
      expect(completed.payments).toEqual([{ instrumentId: amex, amount: 24000 }]);
      expect(completed.instrumentId).toBe(regalia); // still the planned instrument
      expect((await RuleService.getVersion(virtual.ruleId!))?.instrumentId).toBe(regalia);
    });

    it('a rule whose sub-category is archived keeps planning occurrences', async () => {
      const rentId = rent.subCategoryId;
      await RuleService.create(rent);
      await MetadataService.removeItem(rentId); // used by the rule -> archived
      const month = await TransactionService.getForMonth(2026, 11);
      expect(month).toHaveLength(1);
      expect(month[0].subCategoryId).toBe(rentId);
    });
  });
});

describe('rule occurrences are claimed by identity, wherever the completed row is dated', () => {
  /** Completes a virtual occurrence the way the sheet does, optionally changing its date. */
  function complete(occurrence: Transaction, date = occurrence.date) {
    return OccurrenceService.complete(occurrence, { date });
  }

  async function october() {
    await RuleService.create(rent);
    const [occurrence] = await TransactionService.getForMonth(2026, 10);
    return occurrence;
  }

  const isVirtual = (tx: Transaction) => tx.id.startsWith('virtual:');

  it("a completed occurrence moved into November leaves October empty and November's own occurrence in place", async () => {
    const done = await complete(await october());
    await TransactionService.update(done.id, { date: '2026-11-02' });

    expect(await TransactionService.getForMonth(2026, 10)).toEqual([]);
    const november = await TransactionService.getForMonth(2026, 11);
    expect(november.map((tx) => [tx.date, isVirtual(tx)])).toEqual([['2026-11-02', false], ['2026-11-05', true]]);
  });

  it('completing with a changed date in the same save records the month it came from', async () => {
    const done = await complete(await october(), '2026-11-02');
    expect(done.occurrenceMonthKey).toBe('2026-10');
    expect(await TransactionService.getForMonth(2026, 10)).toEqual([]);
    expect(await TransactionService.getForMonth(2026, 11)).toHaveLength(2);
  });

  it("undoing a moved occurrence keeps October's claim and November's own occurrence", async () => {
    const done = await complete(await october(), '2026-11-02');
    await TransactionService.update(done.id, { statusKind: 'planned' });
    expect(await TransactionService.getForMonth(2026, 10)).toEqual([]);
    expect((await TransactionService.getForMonth(2026, 11)).map(isVirtual)).toEqual([false, true]);
  });

  it("deleting a moved occurrence brings back October's planned occurrence", async () => {
    const done = await complete(await october(), '2026-11-02');
    await TransactionService.delete(done.id);
    const [back] = await TransactionService.getForMonth(2026, 10);
    expect(isVirtual(back)).toBe(true);
    expect(back.date).toBe('2026-10-05');
  });

  it("the moved occurrence and November's own, both completed, leave no virtual in November", async () => {
    await complete(await october(), '2026-11-02');
    const [, novemberOwn] = await TransactionService.getForMonth(2026, 11);
    await complete(novemberOwn);
    const november = await TransactionService.getForMonth(2026, 11);
    expect(november).toHaveLength(2);
    expect(november.some(isVirtual)).toBe(false);
  });

  it('refuses to complete the same month twice, saving nothing more', async () => {
    const occurrence = await october();
    await complete(occurrence);
    await expect(complete(occurrence)).rejects.toThrow('This month of the rule is already recorded');
    expect(await TransactionService.getForMonth(2026, 10)).toHaveLength(1);
  });

  it('only completes rule occurrences', async () => {
    const adhoc = await TransactionService.create({ title: 'Gift', plannedAmount: 500, type: 'expense', subCategoryId: rent.subCategoryId });
    await expect(OccurrenceService.complete(adhoc, {})).rejects.toThrow('Only a rule occurrence can be completed here');
  });
});

describe('paying with several instruments (Build B2)', () => {
  let hdfc: string;
  let gpay: string;
  const dinner = async () =>
    TransactionService.create({ title: 'Dinner', type: 'expense', subCategoryId: rent.subCategoryId, plannedAmount: 3000, instrumentId: hdfc, date: '2026-11-10' });

  beforeEach(async () => {
    hdfc = await master.instrument('Credit Card', 'HDFC Regalia');
    gpay = await master.instrument('UPI', 'GPay');
  });

  it('the actual amount is the total of the payments; the plan and the planned instrument stay', async () => {
    const planned = await dinner();
    const done = await TransactionService.update(planned.id, {
      statusKind: 'actual',
      payments: [{ instrumentId: hdfc, amount: 2000 }, { instrumentId: gpay, amount: 1200 }],
    });
    expect(done).toMatchObject({ actualAmount: 3200, plannedAmount: 3000, instrumentId: hdfc });
    const [stored] = await TransactionService.getForMonth(2026, 11);
    expect(stored.payments).toEqual([{ instrumentId: hdfc, amount: 2000 }, { instrumentId: gpay, amount: 1200 }]);
  });

  it('completing without saying how starts with one line: the planned instrument at the planned amount', async () => {
    const done = await TransactionService.update((await dinner()).id, { statusKind: 'actual' });
    expect(done.payments).toEqual([{ instrumentId: hdfc, amount: 3000 }]);
  });

  it('a payment may be left without an instrument', async () => {
    const planned = await TransactionService.create({ title: 'Snack', type: 'expense', subCategoryId: rent.subCategoryId, plannedAmount: 80 });
    const done = await TransactionService.update(planned.id, { statusKind: 'actual' });
    expect(done.payments).toEqual([{ amount: 80 }]);
  });

  it.each([
    ['a zero amount', [{ instrumentId: 'x', amount: 0 }], 'Each payment needs an amount above ₹0.'],
    ['the same instrument twice', 'twice', 'Each instrument can pay only once.'],
    ['two payments without an instrument', [{ amount: 1 }, { amount: 2 }], 'Only one payment can be left without an instrument.'],
  ])('refuses %s, saving nothing', async (_label, lines, message) => {
    const planned = await dinner();
    const payments = lines === 'twice' ? [{ instrumentId: hdfc, amount: 1 }, { instrumentId: hdfc, amount: 2 }] : (lines as { amount: number }[]);
    await expect(TransactionService.update(planned.id, { statusKind: 'actual', payments })).rejects.toThrow(new PaymentValidationError(message as string));
    const [stored] = await TransactionService.getForMonth(2026, 11);
    expect(stored).toMatchObject({ statusKind: 'planned', plannedAmount: 3000 });
  });

  it('back to planned drops the payments and the actual, keeping the plan and its instrument', async () => {
    const planned = await dinner();
    await TransactionService.update(planned.id, { statusKind: 'actual', payments: [{ instrumentId: hdfc, amount: 2000 }, { instrumentId: gpay, amount: 1200 }] });
    const undone = await TransactionService.update(planned.id, { statusKind: 'planned' });
    expect(undone.payments).toBeUndefined();
    expect(undone.actualAmount).toBeUndefined();
    expect(undone).toMatchObject({ plannedAmount: 3000, instrumentId: hdfc });
  });

  it('removing a payment line leaves the remaining total as the actual amount', async () => {
    const planned = await dinner();
    await TransactionService.update(planned.id, { statusKind: 'actual', payments: [{ instrumentId: hdfc, amount: 2000 }, { instrumentId: gpay, amount: 1200 }] });
    const after = await TransactionService.update(planned.id, { payments: [{ instrumentId: hdfc, amount: 2000 }] });
    expect(after.actualAmount).toBe(2000);
  });

  it('every instrument in the payments counts as used', async () => {
    const planned = await dinner();
    await TransactionService.update(planned.id, { statusKind: 'actual', payments: [{ instrumentId: hdfc, amount: 2000 }, { instrumentId: gpay, amount: 1200 }] });
    expect(await MetadataService.removeItem(gpay)).toBe('archived');
  });

  it('a new entry created as completed has nothing planned and one payment', async () => {
    const done = await TransactionService.create({
      title: 'Pharmacy', type: 'expense', subCategoryId: rent.subCategoryId, statusKind: 'actual', actualAmount: 300, instrumentId: hdfc,
    });
    expect(done).toMatchObject({ plannedAmount: 0, actualAmount: 300, payments: [{ instrumentId: hdfc, amount: 300 }] });
  });

  it('stores the payments encrypted, never in a clear column', async () => {
    const planned = await dinner();
    await TransactionService.update(planned.id, { statusKind: 'actual', payments: [{ instrumentId: hdfc, amount: 2000 }, { instrumentId: gpay, amount: 1200 }] });
    const record = await db.transactions.get(planned.id);
    expect(record).not.toHaveProperty('payments');
    expect(JSON.stringify(record)).not.toContain('1200');
  });
});
