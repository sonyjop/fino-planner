import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Given, Step, When, isoDate, monthYear } from '../support/app';

// Data set-up goes through the same forms a person uses (features/README.md).

Given(/^these transactions exist:$/, async ({ app }, table: DataTable) => {
  await app.thenReturn(async () => {
    for (const row of table.hashes()) await app.addTransaction(row);
  });
});

Given(/^these recurring rules exist:$/, async ({ app }, table: DataTable) => {
  await app.thenReturn(async () => {
    for (const row of table.hashes()) await app.addRule(row);
  });
});

Given(/^these instruments exist:$/, async ({ app }, table: DataTable) => {
  await app.thenReturn(async () => {
    for (const row of table.hashes()) await app.addInstrument(row);
  });
});

Given(/^(\d+) planned transactions exist in (\w+ \d{4})$/, async ({ app }, count: string, month: string) => {
  const { year, month: m } = monthYear(month);
  for (let i = 1; i <= Number(count); i++) {
    await app.addTransaction({
      Title: `Planned ${i}`,
      Amount: String(100 * i),
      'Sub-category': 'Essentials › Grocery',
      Date: `${year}-${String(m).padStart(2, '0')}-${String(i).padStart(2, '0')}`,
    });
  }
});

When(/^I add a planned expense "([^"]*)" of (\d+) in "([^"]*)" on (.+)$/, async ({ app }, title: string, amount: string, sub: string, date: string) => {
  await app.addTransaction({ Title: title, Amount: String(amount), 'Sub-category': sub, Date: isoDate(date) });
});

Given(
  /^I have completed the (\w+ \d{4}) occurrence of "([^"]*)"(?: for ([\d,]+))?(?: dated (\d{1,2} \w+ \d{4}))?$/,
  async ({ app }, month: string, rule: string, actual?: string, date?: string) => {
    await app.completeOccurrence(month, rule, { actual, date });
  },
);

Given(
  /^"([^"]*)", planned at ([\d,]+), was paid ([\d,]+) with "([^"]*)" and ([\d,]+) with "([^"]*)"$/,
  async ({ app }, title: string, planned: string, first: string, firstWith: string, second: string, secondWith: string) => {
    await app.paySplit(title, planned, [
      { amount: first, with: firstWith },
      { amount: second, with: secondWith },
    ]);
  },
);

Given(/^I have skipped the (\w+ \d{4}) occurrence of "([^"]*)"$/, async ({ app }, month: string, rule: string) => {
  await app.skipOccurrence(month, rule);
});

Step(/^I (?:have completed|complete) "([^"]*)" for ([\d,]+)$/, async ({ app }, title: string, actual: string) => {
  await app.completeTransaction(title, actual);
});

Given(/^I have moved "([^"]*)" back to planned$/, async ({ app }, title: string) => {
  await (await app.row(title, 'Completed')).click();
  await app.choose('Status', 'Planned');
  await app.tap('Save');
  await app.expectSheetClosed();
});

Given(/^I have deleted the transaction "([^"]*)"$/, async ({ app }, title: string) => {
  await (await app.row(title)).click();
  await app.tap('Delete');
  await app.tap('Delete permanently');
  await app.expectSheetClosed();
});

Given(/^I have (paused|resumed|stopped) "([^"]*)"$/, async ({ app }, action: string, rule: string) => {
  await app.ruleAction(rule, { paused: 'Pause', resumed: 'Resume', stopped: 'Stop rule' }[action]!);
});

Given(
  /^I have changed the amount of "([^"]*)" to ([\d,]+)(?: effective (\d{1,2} \w+ \d{4}))?$/,
  async ({ app }, rule: string, amount: string, effective?: string) => {
    const changes: Record<string, string> = { Amount: amount.replace(/,/g, '') };
    if (effective) changes['Start Date'] = isoDate(effective);
    await app.reviseRule(rule, changes);
  },
);

// --- Master Data set-up -------------------------------------------------------

Given(
  /^I have added a category "([^"]*)" with (?:sub-category "([^"]*)"|no sub-categories)$/,
  async ({ app, page }, name: string, sub?: string) => {
    await app.ensureTab('Master Data');
    await page.getByRole('button', { name: 'Add category', exact: true }).click();
    await app.fill('Name', name);
    await app.tap('Create category');
    await expect(app.sheetTitled(name)).toBeVisible();
    if (sub) {
      await app.fill('New sub-category', sub);
      await app.tap('Add');
      await expect(app.subCategoryItem(sub)).toBeVisible();
    }
    await app.tap('Close');
  },
);

Given(/^I have archived the category "([^"]*)"$/, async ({ app }, name: string) => {
  // Only something that has been used is archived; never-used things are deleted.
  await app.useOnce(await app.firstSubCategory(name));
  await app.openCategory(name);
  await app.tap('Remove category');
  await expect(app.page.getByText(/is in use — archived/)).toBeVisible();
  await app.tap('Close');
});

Given(/^I have renamed the category "([^"]*)" to "([^"]*)"$/, async ({ app }, name: string, newName: string) => {
  await app.openCategory(name);
  await app.fill('Name', newName);
  await app.tap('Save changes');
  await app.expectSheetClosed();
});

Given(
  /^I have removed the sub-category "([^"]*)" from "([^"]*)"( after using it)?$/,
  async ({ app }, sub: string, category: string, afterUsing?: string) => {
    if (afterUsing) await app.useOnce(`${category} › ${sub}`);
    await app.openCategory(category);
    await app.subCategoryItem(sub).getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(app.page.getByText(`“${sub}” is in use — archived, not deleted`)).toBeVisible();
    await app.tap('Close');
  },
);

Given(/^an instrument "([^"]*)" under "([^"]*)" has been used and then removed$/, async ({ app }, label: string, mode: string) => {
  const [nickname, last4] = label.split(' ••');
  await app.addInstrument({ 'Payment mode': mode, Nickname: nickname, 'Last 4': last4 ?? '' });
  await app.useOnce('Essentials › Grocery', label);
  await app.ensureTab('Master Data');
  await app.paymentMode(mode).getByRole('button', { name: label, exact: true }).click();
  await app.tap('Remove');
  await expect(app.page.getByText(/is in use — archived/)).toBeVisible();
  await app.tap('Close');
});

// --- Invalid forms --------------------------------------------------------------

When(/^I fill in a valid (entry|rule) but leave "([^"]*)" empty$/, async ({ app }, kind: string, empty: string) => {
  // A real sub-category, so the only missing value is the one the scenario leaves empty.
  await app.choose('Sub-category', 'Housing › House Rent');
  if (kind === 'entry') {
    await app.fill('Title', 'Test entry');
    await app.fill('Amount', '100');
  } else {
    await app.fill('Rule Name', 'Test rule');
    await app.fill('Amount', '100');
    await app.fill('Day of Month', '5');
  }
  await app.fill(empty, '');
});
