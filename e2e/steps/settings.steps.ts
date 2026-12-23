import { expect } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Then, When } from '../support/app';

interface Exported {
  name: string;
  path: string;
}

function exported(scratch: Record<string, unknown>): Exported {
  const file = scratch.exported as Exported | undefined;
  if (!file) throw new Error('Export the data first');
  return file;
}

function chooseFile(page: import('@playwright/test').Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  return page.getByLabel('Export file').setInputFiles(file);
}

When(/^I export my data$/, async ({ app, page }) => {
  const [download] = await Promise.all([page.waitForEvent('download'), app.tap('Export data')]);
  const path = join(mkdtempSync(join(tmpdir(), 'fino-export-')), download.suggestedFilename());
  await download.saveAs(path);
  app.scratch.exported = { name: download.suggestedFilename(), path } satisfies Exported;
});

Then(/^a file named "([^"]*)" is saved$/, async ({ app }, name: string) => {
  expect(exported(app.scratch).name).toBe(name);
});

Then(/^the file holds (\d+) transactions and is not encrypted$/, async ({ app }, count: string) => {
  const text = readFileSync(exported(app.scratch).path, 'utf8');
  const file = JSON.parse(text);
  expect(file.transactions).toHaveLength(Number(count));
  // Readable as it stands: titles and amounts appear in the clear.
  const rent = file.transactions.find((t: { title: string }) => t.title === 'Rent');
  expect(rent.plannedAmount).toBe(24000.5);
  expect(text).not.toContain('cipherPayload');
});

When(/^I choose the exported file$/, async ({ app, page }) => {
  await chooseFile(page, exported(app.scratch).path);
});

When(/^I import the exported file$/, async ({ app, page }) => {
  await chooseFile(page, exported(app.scratch).path);
  await app.tap('Replace everything');
  await app.tap('Replace permanently');
});

When(/^I import a file containing "([^"]*)"$/, async ({ page }, text: string) => {
  await chooseFile(page, { name: 'data.json', mimeType: 'application/json', buffer: Buffer.from(text) });
});

When(/^I import the exported file as if made by a newer version$/, async ({ app, page }) => {
  const file = JSON.parse(readFileSync(exported(app.scratch).path, 'utf8'));
  file.format = 99;
  await chooseFile(page, { name: 'newer.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
});

When(/^I import the exported file with a damaged transaction$/, async ({ app, page }) => {
  const file = JSON.parse(readFileSync(exported(app.scratch).path, 'utf8'));
  file.transactions[0].monthKey = 'November';
  const path = join(mkdtempSync(join(tmpdir(), 'fino-damaged-')), 'damaged.json');
  writeFileSync(path, JSON.stringify(file));
  await chooseFile(page, path);
});

When(/^I add a monthly rule "([^"]*)" of (\d+)$/, async ({ app }, name: string, amount: string) => {
  await app.addRule({
    Name: name,
    Type: 'Expense',
    Amount: String(amount),
    'Sub-category': 'Essentials › Grocery',
    Repeats: 'Monthly',
    Day: '10',
    'Start date': '2026-11-01',
  } as never);
});
