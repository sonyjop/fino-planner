import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Then, plainNumber, quoted, rupees } from '../support/app';

const COLUMN = { income: 0, expense: 2 } as const;

Then(/^the year selector shows "([^"]*)"$/, async ({ page }, label: string) => {
  await expect(page.getByText(/^FY \d{4}–\d{2}$/)).toHaveText(label);
});

async function monthLabels(app: import('../support/app').App): Promise<string[]> {
  await expect(app.monthTable()).toBeVisible();
  return (await app.monthTable().locator('tbody tr th').allInnerTexts()).map((t) => t.trim());
}

Then(/^the monthwise table runs from "([^"]*)" to "([^"]*)"$/, async ({ app }, first: string, last: string) => {
  await expect.poll(async () => {
    const labels = await monthLabels(app);
    return [labels[0], labels[11]];
  }).toEqual([first, last]);
});

Then(/^the monthwise table rows are (.+)$/, async ({ app }, list: string) => {
  await expect.poll(() => monthLabels(app)).toEqual(quoted(list));
});

Then(/^the monthwise table has columns (.+), each split into "([^"]*)" and "([^"]*)"$/, async ({ app }, groups: string, a: string, b: string) => {
  const head = app.monthTable().locator('thead tr');
  await expect(head.nth(0).locator('th')).toHaveText(['Month', ...quoted(groups)]);
  await expect(head.nth(1).locator('th')).toHaveText(quoted(groups).flatMap(() => [a, b]));
});

/** Planned and done for one month, or null while that row isn't on screen yet (so polls retry). */
async function plannedDone(app: import('../support/app').App, month: string, type: 'income' | 'expense'): Promise<number[] | null> {
  const cells = await app.monthCells(month);
  if (cells.length < 6) return null;
  return [rupees(cells[COLUMN[type]]), rupees(cells[COLUMN[type] + 1])];
}

Then(
  /^the "([^"]*)" row shows (income|expense) planned ([\d,-]+) and done ([\d,-]+)$/,
  async ({ app }, month: string, type: 'income' | 'expense', planned: string, done: string) => {
    await expect.poll(() => plannedDone(app, month, type)).toEqual([plainNumber(planned), plainNumber(done)]);
  },
);

Then(/^every month row shows expense planned ([\d,]+) and done ([\d,]+)$/, async ({ app }, planned: string, done: string) => {
  const labels = (await monthLabels(app)).slice(0, 12);
  for (const month of labels) {
    await expect.poll(() => plannedDone(app, month, 'expense'), { message: month }).toEqual([plainNumber(planned), plainNumber(done)]);
  }
});

Then(/^the "([^"]*)" row shows "([^"]*)" for expense planned$/, async ({ app }, month: string, text: string) => {
  await expect.poll(async () => (await app.monthCells(month))[COLUMN.expense]).toBe(text);
});

Then(/^the months with planned expense are exactly:$/, async ({ app }, table: DataTable) => {
  const expected = table.hashes().map((r) => [r.Month, plainNumber(r.Planned)]);
  await expect.poll(async () => {
    const out: (string | number)[][] = [];
    for (const month of (await monthLabels(app)).slice(0, 12)) {
      const [planned] = (await plannedDone(app, month, 'expense')) ?? [0];
      if (planned > 0) out.push([month, planned]);
    }
    return out;
  }).toEqual(expected);
});

Then(/^the yearly totals show:$/, async ({ app }, table: DataTable) => {
  const rows = table.raw().slice(1);
  for (const [name, planned, committed] of rows) {
    await expect.poll(() => app.totals(name as 'Income' | 'Expense' | 'Net'), { message: `${name} totals` }).toEqual([planned, committed]);
  }
});

Then(/^the "FY total" row matches the yearly totals card$/, async ({ app }) => {
  const cells = (await app.monthCells('FY total')).map(rupees);
  const card = [...(await app.totals('Income')), ...(await app.totals('Expense')), ...(await app.totals('Net'))].map(rupees);
  expect(cells).toEqual(card);
});

Then(/^the "FY total" row equals the sum of the twelve month rows$/, async ({ app }) => {
  const labels = (await monthLabels(app)).slice(0, 12);
  const sums = [0, 0, 0, 0, 0, 0];
  for (const month of labels) (await app.monthCells(month)).map(rupees).forEach((v, i) => (sums[i] += v));
  expect((await app.monthCells('FY total')).map(rupees)).toEqual(sums);
});

Then(/^the planned net is shown in the expense colour$/, async ({ app }) => {
  const net = app.totalsTable().locator('tr').filter({ has: app.headerCell('Net') }).locator('td span').first();
  const expense = app.totalsTable().locator('th').filter({ hasText: /^Expense$/ });
  const [netColour, expenseColour] = [
    await net.evaluate((el) => getComputedStyle(el).color),
    await expense.evaluate((el) => getComputedStyle(el).color),
  ];
  expect(netColour).toBe(expenseColour);
});

Then(/^the "([^"]*)" row is highlighted as the current month$/, async ({ app }, month: string) => {
  await expect(app.monthRow(month)).toHaveAttribute('aria-current', 'date');
});

Then(/^no other month row is highlighted$/, async ({ app }) => {
  await expect(app.monthTable().locator('tr[aria-current]')).toHaveCount(1);
});

Then(/^no month row is highlighted$/, async ({ app }) => {
  await expect(app.monthTable()).toBeVisible();
  await expect(app.monthTable().locator('tr[aria-current]')).toHaveCount(0);
});

Then(/^the monthwise table scrolls sideways on its own$/, async ({ app }) => {
  const scroller = app.monthTable().locator('xpath=..');
  expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

Then(/^the month column stays visible while it does$/, async ({ app }) => {
  const scroller = app.monthTable().locator('xpath=..');
  const cell = app.monthRow('Apr 2026').locator('th');
  const before = await cell.boundingBox();
  await scroller.evaluate((el) => el.scrollBy(el.scrollWidth, 0));
  expect(await scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect((await cell.boundingBox())?.x).toBe(before?.x);
});

// --- Category tables --------------------------------------------------------------

Then(/^the (Income|Expense) category table shows:$/, async ({ app }, type: 'Income' | 'Expense', table: DataTable) => {
  const expected = table.hashes().map((r) => [r.Category, plainNumber(r.Planned), plainNumber(r.Committed), r.Share]);
  await expect.poll(async () =>
    (await app.categoryRows(type)).map(([name, planned, committed, share]) => [name, rupees(planned), rupees(committed), share ?? '']),
  ).toEqual(expected);
});

Then(/^the (Income|Expense) category table (shows|does not show) "([^"]*)"$/, async ({ app }, type: 'Income' | 'Expense', mode: string, name: string) => {
  const names = () => app.categoryRows(type).then((rows) => rows.map((r) => r[0]));
  if (mode === 'shows') await expect.poll(names).toContain(name);
  else await expect.poll(names).not.toContain(name);
});

Then(/^the (Income|Expense) category table shows "([^"]*)" with its icon and colour$/, async ({ app }, type: 'Income' | 'Expense', name: string) => {
  const header = app.categoryTable(type).locator('tbody th').filter({ hasText: name });
  await expect(header.locator('svg')).toBeVisible();
  const colour = await header.locator('svg').evaluate((el) => getComputedStyle(el.parentElement!).color);
  expect(colour).not.toBe('rgb(107, 114, 128)'); // the grey used for Uncategorised
});

Then(/^the (Income|Expense) category table lists only "([^"]*)"$/, async ({ app }, type: 'Income' | 'Expense', name: string) => {
  await expect.poll(async () => (await app.categoryRows(type)).map((r) => r[0]).filter((n) => n !== 'Total')).toEqual([name]);
});

Then(/^I do not see an Income category table$/, async ({ app }) => {
  await expect(app.monthTable()).toBeVisible();
  await expect(app.categoryTable('Income')).toHaveCount(0);
});

Then(/^the (Income|Expense) category total matches the yearly (?:income|expense) totals$/, async ({ app }, type: 'Income' | 'Expense') => {
  const total = (await app.categoryRows(type)).find((r) => r[0] === 'Total')!;
  const card = (await app.totals(type)).map(rupees);
  expect([rupees(total[1]), rupees(total[2])]).toEqual(card);
});
