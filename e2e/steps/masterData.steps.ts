import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Step, Then, quoted } from '../support/app';

// --- Screen -------------------------------------------------------------------

Then(/^I see a "([^"]*)" card showing (\d+)$/, async ({ page }, label: string, count: string) => {
  const card = page.getByText(label, { exact: true }).locator('xpath=..');
  await expect(card).toContainText(String(count));
  await expect(page.getByTestId('total-categories')).toHaveText(String(count));
});

Then(/^I (see|do not see) a "([^"]*)" section$/, async ({ page }, mode: string, name: string) => {
  const heading = page.getByRole('heading', { level: 2, name, exact: true });
  if (mode === 'see') await expect(heading).toBeVisible();
  else await expect(heading).toHaveCount(0);
});

Then(/^I see a "([^"]*)" section with an "([^"]*)" button$/, async ({ page }, name: string, button: string) => {
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: button, exact: true })).toBeVisible();
});

Then(/^I see a "([^"]*)" switch$/, async ({ page }, name: string) => {
  await expect(page.getByRole('checkbox', { name })).toBeVisible();
});

Step(/^I turn (on|off) "([^"]*)"$/, async ({ page }, state: string, name: string) => {
  await page.getByRole('checkbox', { name }).setChecked(state === 'on');
});

Then(/^there is no way to add a status$/, async ({ page }) => {
  await expect(page.getByRole('heading', { name: /status/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /status/i })).toHaveCount(0);
});

// --- Categories -----------------------------------------------------------------

async function categoryCards(page: import('@playwright/test').Page): Promise<string[][]> {
  const grid = page.getByRole('heading', { level: 2, name: 'Categories', exact: true }).locator('xpath=../..');
  const texts = await grid.getByRole('button').filter({ hasNotText: 'Add' }).allInnerTexts();
  return texts.map((t) => t.split('\n').map((l) => l.trim()).filter(Boolean));
}

Then(/^the Categories section shows, in order:$/, async ({ page }, table: DataTable) => {
  const expected = table.hashes().map((r) => [r.Category, r['Sub-categories']]);
  await expect.poll(() => categoryCards(page)).toEqual(expected);
});

Then(
  /^the Categories section (includes|does not include) "([^"]*)"(?: (marked|with) "([^"]*)")?$/,
  async ({ app, page }, mode: string, name: string, _how?: string, detail?: string) => {
    await app.ensureTab('Master Data');
    const card = app.categoryCard(name);
    if (mode === 'does not include') return expect(card).toHaveCount(0);
    await expect(card).toBeVisible();
    if (detail) await expect(card).toContainText(detail);
    void page;
  },
);

Step(/^I tap the "([^"]*)" category$/, async ({ app }, name: string) => {
  await app.openCategory(name);
});

Step(/^I tap "([^"]*)" for the sub-category "([^"]*)"$/, async ({ app }, action: string, sub: string) => {
  await app.subCategoryItem(sub).getByRole('button', { name: action, exact: true }).click();
});

Step(/^I rename the sub-category "([^"]*)" to "([^"]*)"$/, async ({ app }, sub: string, name: string) => {
  await app.subCategoryItem(sub).getByRole('button', { name: 'Rename', exact: true }).click();
  const input = app.sheet.getByRole('textbox', { name: `Rename ${sub}` });
  await input.fill(name);
  await input.locator('xpath=..').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(app.subCategoryItem(name)).toBeVisible();
});

Then(
  /^"([^"]*)" is (not )?listed under "(Sub-categories|Archived)"(?: with a "([^"]*)" button)?$/,
  async ({ app, page }, sub: string, not: string | undefined, heading: 'Sub-categories' | 'Archived', button?: string) => {
    const item = app.subCategoryList(heading).locator('li').filter({ has: page.getByText(sub, { exact: true }) });
    if (not) return expect(item).toHaveCount(0);
    await expect(item).toBeVisible();
    if (button) await expect(item.getByRole('button', { name: button, exact: true })).toBeVisible();
  },
);

Then(/^"([^"]*)" still has (\d+) sub-categories$/, async ({ app }, _category: string, count: string) => {
  await expect(app.subCategoryList('Sub-categories').locator('li')).toHaveCount(Number(count));
});

Then(/^the sub-category "([^"]*)" offers "([^"]*)"$/, async ({ app }, sub: string, action: string) => {
  await expect(app.subCategoryItem(sub).getByRole('button', { name: action, exact: true })).toBeVisible();
});

Then(/^each sub-category offers only "([^"]*)" and "([^"]*)"$/, async ({ app }, a: string, b: string) => {
  const items = app.subCategoryList('Sub-categories').locator('li');
  for (let i = 0; i < (await items.count()); i++) {
    await expect(items.nth(i).getByRole('button')).toHaveText([a, b]);
  }
});

// --- Payment modes and instruments ----------------------------------------------

async function modeNames(page: import('@playwright/test').Page): Promise<string[]> {
  const labels = await page.locator('button[aria-label^="Add instrument to "]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-label')!.replace('Add instrument to ', '')),
  );
  return labels;
}

Then(/^the Payment section shows(?:, in order,| exactly) (.+)$/, async ({ page }, list: string) => {
  await expect.poll(() => modeNames(page)).toEqual(quoted(list));
});

Then(/^each payment mode offers only an "Add instrument to <mode>" button$/, async ({ app, page }) => {
  for (const mode of await modeNames(page)) {
    await expect(app.paymentMode(mode).locator('xpath=./div').getByRole('button')).toHaveCount(1);
  }
});

Then(/^no payment mode can be renamed, archived or deleted$/, async ({ page }) => {
  const payment = page.getByRole('heading', { level: 2, name: 'Payment', exact: true }).locator('xpath=..');
  await expect(payment.getByRole('button', { name: /^(Rename|Remove|Archive|Delete)/ })).toHaveCount(0);
});

Then(/^"([^"]*)" has one instrument, "([^"]*)"$/, async ({ app }, mode: string, label: string) => {
  await expect.poll(() => app.instruments(mode)).toEqual([label]);
});

Then(/^"([^"]*)" lists no instruments$/, async ({ app }, mode: string) => {
  await app.ensureTab('Master Data');
  await expect.poll(() => app.instruments(mode)).toEqual([]);
});

Then(
  /^"([^"]*)" lists the instruments? ((?:"[^"]*"(?: and )?)+)(?: marked "([^"]*)")?$/,
  async ({ app }, mode: string, list: string, mark?: string) => {
    await app.ensureTab('Master Data');
    const expected = quoted(list).map((label) => (mark ? `${label} ${mark}` : label));
    await expect.poll(() => app.instruments(mode)).toEqual(expected);
  },
);

Step(/^I tap the instrument "([^"]*)" under "([^"]*)"$/, async ({ app }, label: string, mode: string) => {
  await app.ensureTab('Master Data');
  await app.paymentMode(mode).locator('ul button').filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).click();
  await expect(app.sheet).toBeVisible();
});

Step(/^I choose the "([^"]*)" (icon|colour)$/, async ({ app }, option: string, kind: string) => {
  await app.sheet
    .getByRole('radiogroup', { name: kind === 'icon' ? 'Icon' : 'Colour' })
    .getByRole('radio', { name: option, exact: true })
    .click();
});

// --- Pickers --------------------------------------------------------------------

async function optionsOf(app: import('../support/app').App, picker: string): Promise<{ group: string; label: string; selected: boolean }[]> {
  const select = await app.field(picker);
  return select.evaluate((el) =>
    [...(el as HTMLSelectElement).options].map((o) => ({
      group: o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : '',
      label: o.textContent?.trim() ?? '',
      selected: o.selected,
    })),
  );
}

Then(/^the "([^"]*)" picker has no "([^"]*)" group$/, async ({ app }, picker: string, group: string) => {
  expect((await optionsOf(app, picker)).filter((o) => o.group === group)).toEqual([]);
});

Then(/^the "([^"]*)" picker offers "([^"]*)" under (.+)$/, async ({ app }, picker: string, label: string, groups: string) => {
  const options = await optionsOf(app, picker);
  for (const group of quoted(groups)) {
    expect(options.some((o) => o.group === group && o.label === label), `"${label}" under "${group}"`).toBe(true);
  }
});

Then(/^the "([^"]*)" picker does not offer "([^"]*)"$/, async ({ app }, picker: string, label: string) => {
  expect((await optionsOf(app, picker)).map((o) => o.label)).not.toContain(label);
});

Then(/^the "([^"]*)" picker shows the groups (.+), in that order$/, async ({ app }, picker: string, list: string) => {
  const groups = [...new Set((await optionsOf(app, picker)).map((o) => o.group).filter(Boolean))];
  expect(groups).toEqual(quoted(list));
});

Then(/^the "([^"]*)" group offers (.+)$/, async ({ app }, group: string, list: string) => {
  const options = await optionsOf(app, 'Sub-category');
  expect(options.filter((o) => o.group === group).map((o) => o.label)).toEqual(quoted(list));
});

Then(/^the "([^"]*)" picker shows "([^"]*)" as selected$/, async ({ app }, picker: string, label: string) => {
  expect((await optionsOf(app, picker)).find((o) => o.selected)?.label).toBe(label);
});
