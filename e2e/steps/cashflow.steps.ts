import { expect } from '@playwright/test';
import { Given, Step, Then, When, quoted } from '../support/app';

type Section = 'Upcoming' | 'Completed';

Then(/^the month selector shows "([^"]*)"$/, async ({ app }, label: string) => {
  await expect(app.monthLabel()).toHaveText(label);
});

Step(/^I (?:go to|am viewing) (\w+ \d{4})$/, async ({ app }, month: string) => {
  await app.goToMonth(month);
});

Step(/^I tap the "([^"]*)" row$/, async ({ app }, name: string) => {
  // On the Summary tab this is a month row; elsewhere a transaction row.
  if (await app.heading('Annual Summary').isVisible()) await app.monthRow(name).click();
  else await (await app.row(name)).click();
});

Step(/^I tap the completed "([^"]*)" row$/, async ({ app }, name: string) => {
  await (await app.row(name, 'Completed')).click();
});

Then(/^"([^"]*)" is (not )?listed under (Upcoming|Completed)$/, async ({ app }, title: string, not: string | undefined, section: Section) => {
  await app.ensureTab('Cashflow');
  const poll = expect.poll(() => app.titles(section), { message: `${section} titles` });
  if (not) await poll.not.toContain(title);
  else await poll.toContain(title);
});

Then(/^(Upcoming|Completed) lists ("[^"]*"(?:, "[^"]*")*)(?: in that order)?$/, async ({ app }, section: Section, list: string) => {
  await expect.poll(() => app.titles(section)).toEqual(quoted(list));
});

Then(/^Upcoming lists "([^"]*)" once$/, async ({ app }, title: string) => {
  await expect.poll(async () => (await app.titles('Upcoming')).filter((t) => t === title).length).toBe(1);
});

Then(/^nothing is added to Upcoming$/, async ({ app }) => {
  expect(await app.titles('Upcoming')).toEqual([]);
});

Then(/^the "([^"]*)" row shows "([^"]*)"$/, async ({ app }, title: string, text: string) => {
  await expect.poll(async () => (await (await app.row(title)).innerText()).replace(/\s*\n\s*/g, ' ')).toContain(text);
});

Then(/^the "([^"]*)" row shows no payment information$/, async ({ app }, title: string) => {
  const lines = (await (await app.row(title)).innerText()).split('\n').map((l) => l.trim()).filter(Boolean);
  expect(lines, 'title, sub-category · date, amount — and nothing else').toHaveLength(3);
});

Then(/^the "(Income|Expenses)" card shows "([^"]*)" with "([^"]*)"$/, async ({ app }, title: 'Income' | 'Expenses', actual: string, planned: string) => {
  await app.settled();
  await expect.poll(() => app.card(title)).toEqual([title, actual, planned]);
});

Then(/^the net this month is "([^"]*)"$/, async ({ app, page }, amount: string) => {
  await app.settled();
  const card = page.getByText('Net this month', { exact: true }).locator('xpath=..');
  await expect.poll(async () => (await card.innerText()).split('\n')[1]?.trim()).toBe(amount);
});

Then(/^the Upcoming list scrolls on its own$/, async ({ app }) => {
  await app.showSection('Upcoming');
  const list = app.section('Upcoming').locator('div').filter({ has: app.page.getByRole('button') }).first();
  const scrolls = await list.evaluate((el) => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY !== 'visible');
  expect(scrolls).toBe(true);
  app.scratch.upcomingList = list;
});

/** The area the Cashflow screen sits in — it scrolls only if the screen is taller than it. */
function cashflowArea(app: import('../support/app').App) {
  return app.page.locator('[aria-busy]').filter({ has: app.heading('Cashflow') }).locator('xpath=..');
}

Then(/^the Cashflow screen itself does not scroll$/, async ({ app }) => {
  await app.settled();
  const { scrollHeight, clientHeight } = await cashflowArea(app).evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
  expect(scrollHeight, 'Cashflow area height').toBeLessThanOrEqual(clientHeight);
});

Then(/^the add button covers neither list$/, async ({ app, page }) => {
  await app.settled();
  const add = await page.getByRole('button', { name: 'Add transaction', exact: true }).boundingBox();
  for (const name of ['Upcoming', 'Completed'] as const) {
    await app.showSection(name);
    const list = await app.section(name).locator('div').filter({ has: page.getByRole('button') }).first().boundingBox();
    expect(list!.y + list!.height, `bottom of the ${name} list`).toBeLessThanOrEqual(add!.y);
  }
});

Then(/^scrolling it does not move the month selector or the net this month$/, async ({ app, page }) => {
  const month = app.monthLabel();
  const balance = page.getByText('Net this month', { exact: true });
  const before = [await month.boundingBox(), await balance.boundingBox()];
  await app.showSection('Upcoming');
  const list = app.section('Upcoming').locator('div').filter({ has: page.getByRole('button') }).first();
  await list.evaluate((el) => el.scrollBy(0, 200));
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect([await month.boundingBox(), await balance.boundingBox()]).toEqual(before);
});

Given(/^I am using a short, wide window$/, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
});

Then(/^the Completed list has room for at least (\d+) rows?$/, async ({ app }, count: string) => {
  await app.showSection('Completed');
  await app.settled();
  const rows = app.section('Completed').getByRole('button');
  await expect(rows).not.toHaveCount(0);
  // Rows squeezed out of a zero-height list still exist, so check the space they have.
  const row = await rows.first().boundingBox();
  const list = await app.section('Completed').locator('div').filter({ has: app.page.getByRole('button') }).first().boundingBox();
  expect(list!.height).toBeGreaterThanOrEqual(row!.height * Number(count));
});

// --- Compact layout and search ------------------------------------------------------

Then(/^the "(Income|Expenses)" card, the "(Income|Expenses)" card and the net this month are on one row$/, async ({ app, page }, a: string, b: string) => {
  await app.settled();
  const top = async (text: string) => (await page.getByText(text, { exact: true }).first().boundingBox())!.y;
  const tops = [await top(a), await top(b), await top('Net this month')];
  expect(Math.max(...tops) - Math.min(...tops), 'card titles on one row').toBeLessThanOrEqual(2);
});

Then(/^nothing sits above the month selector but the top of the screen$/, async ({ app, page }) => {
  await app.settled();
  const month = (await app.monthLabel().boundingBox())!;
  expect(month.y, 'month selector top').toBeLessThanOrEqual(40);
  await expect(page.getByText('Plan ahead, stay in control')).toHaveCount(0);
});

Then(/^the month selector and cards take about a fifth of the screen$/, async ({ app }) => {
  await app.settled();
  const area = (await cashflowArea(app).boundingBox())!;
  const top = (await app.monthLabel().boundingBox())!;
  const tabs = (await app.cashflowTab('Upcoming').boundingBox())!;
  const share = (tabs.y - area.y) / area.height;
  expect(share, `share above the tabs (${top.y}..${tabs.y} of ${area.height})`).toBeGreaterThan(0.12);
  expect(share).toBeLessThan(0.26);
});

Then(/^the open list takes most of the rest of the screen$/, async ({ app }) => {
  await app.settled();
  const area = (await cashflowArea(app).boundingBox())!;
  const panel = (await app.page.getByRole('tabpanel').boundingBox())!;
  expect(panel.height / area.height, `list ${panel.height} of ${area.height}`).toBeGreaterThan(0.45);
});

Then(/^the (Upcoming|Completed) tab is open$/, async ({ app }, name: Section) => {
  await app.ensureTab('Cashflow');
  await expect(app.cashflowTab(name)).toHaveAttribute('aria-selected', 'true');
});

When(/^I open the (Upcoming|Completed) tab$/, async ({ app }, name: Section) => {
  await app.showSection(name);
});

Then(/^the "(Upcoming|Completed)" tab counts (\d+)$/, async ({ app }, name: Section, count: string) => {
  await app.ensureTab('Cashflow');
  await expect(app.cashflowTab(name)).toHaveText(new RegExp(`${count}$`));
});

Then(/^"([^"]*)" is not shown$/, async ({ app, page }, title: string) => {
  await app.settled();
  await expect(page.getByRole('tabpanel').getByRole('button', { name: new RegExp(title) })).toHaveCount(0);
});

When(/^I search (Upcoming|Completed) for "([^"]*)"$/, async ({ app }, section: Section, text: string) => {
  await app.showSection(section);
  await app.page.getByRole('searchbox', { name: `Search ${section}` }).fill(text);
});

When(/^I clear the (Upcoming|Completed) search$/, async ({ app }, section: Section) => {
  await app.showSection(section);
  await app.page.getByRole('searchbox', { name: `Search ${section}` }).fill('');
});
