import { expect } from '@playwright/test';
import { Step, Then, quoted } from '../support/app';

Step(/^I tap the "([^"]*)" rule row$/, async ({ app }, name: string) => {
  await app.openRule(name);
});

Then(/^the "([^"]*)" rule row shows "([^"]*)"$/, async ({ app }, name: string, text: string) => {
  await app.ensureTab('Rules');
  await expect(app.ruleRow(name).first()).toContainText(text);
});

Then(/^the "([^"]*)" rule row shows status "([^"]*)"$/, async ({ app }, name: string, status: string) => {
  await app.ensureTab('Rules');
  await expect(app.ruleRow(name).first()).toContainText(status);
});

Then(/^the rules list shows only "([^"]*)"$/, async ({ app }, name: string) => {
  await expect.poll(() => app.ruleNames()).toEqual([name]);
});

Then(/^the rules list shows "([^"]*)" once, as "([^"]*)"$/, async ({ app }, name: string, version: string) => {
  await app.ensureTab('Rules');
  await expect(app.ruleRow(name)).toHaveCount(1);
  await expect(app.ruleRow(name)).toContainText(version);
});

Step(/^I tap the "([^"]*)" filter chip$/, async ({ page }, chip: string) => {
  await page.getByRole('button', { name: new RegExp(`^${chip} \\d+$`) }).click();
});

Then(/^the filter chips read (.+)$/, async ({ page }, list: string) => {
  const chips = page.getByRole('button', { name: /^(All|Active|Paused|Stopped|Inactive) \d+$/ });
  await expect(chips).toHaveText(quoted(list));
});

Then(/^the filter chips all show without scrolling sideways$/, async ({ page }) => {
  const row = page.getByRole('button', { name: /^All \d+$/ }).locator('xpath=..');
  const { scrollWidth, clientWidth } = await row.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  expect(scrollWidth, 'chip row width').toBeLessThanOrEqual(clientWidth);
});

Then(/^there is no "([^"]*)" filter chip$/, async ({ page }, chip: string) => {
  await expect(page.getByRole('button', { name: new RegExp(`^${chip} \\d+$`) })).toHaveCount(0);
});

Then(/^no rule is added$/, async ({ app }) => {
  await expect(app.ruleRows()).toHaveCount(0);
});

Then(/^there are no fields to edit and no "([^"]*)" or "([^"]*)" button$/, async ({ app }, a: string, b: string) => {
  await expect(app.sheet.locator('input, select, textarea')).toHaveCount(0);
  await expect(app.sheet.getByRole('button', { name: a, exact: true })).toHaveCount(0);
  await expect(app.sheet.getByRole('button', { name: b, exact: true })).toHaveCount(0);
});
