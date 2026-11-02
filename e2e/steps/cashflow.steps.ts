import { expect } from '@playwright/test';
import { Step, Then, quoted } from '../support/app';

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

Then(/^(Upcoming|Completed) lists (.+) in that order$/, async ({ app }, section: Section, list: string) => {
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

Then(/^the projected balance is "([^"]*)"$/, async ({ app, page }, amount: string) => {
  await app.settled();
  const card = page.getByText('Projected Balance', { exact: true }).locator('xpath=..');
  await expect.poll(async () => (await card.innerText()).split('\n')[1]?.trim()).toBe(amount);
});

Then(/^the Upcoming list scrolls on its own$/, async ({ app }) => {
  const list = app.section('Upcoming').locator('div').filter({ has: app.page.getByRole('button') }).first();
  const scrolls = await list.evaluate((el) => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY !== 'visible');
  expect(scrolls).toBe(true);
  app.scratch.upcomingList = list;
});

Then(/^scrolling it does not move the month selector or the projected balance$/, async ({ app, page }) => {
  const month = app.monthLabel();
  const balance = page.getByText('Projected Balance', { exact: true });
  const before = [await month.boundingBox(), await balance.boundingBox()];
  const list = app.section('Upcoming').locator('div').filter({ has: page.getByRole('button') }).first();
  await list.evaluate((el) => el.scrollBy(0, 200));
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect([await month.boundingBox(), await balance.boundingBox()]).toEqual(before);
});
