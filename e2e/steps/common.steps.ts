import { expect } from '@playwright/test';
import { App, Given, Step, Then, When, isoDate, quoted } from '../support/app';
import { FAKE_CLOUD_KEY } from '../../src/services/identity/fakeKeys';

const TAB_HEADINGS: Record<string, string> = {
  Cashflow: 'Cashflow',
  Rules: 'Recurring Rules',
  'Master Data': 'Master Data',
  Summary: 'Annual Summary',
};

// --- Launch, clock and lock ---------------------------------------------------

Given(/^today is (\d{1,2} \w+ \d{4})$/, async ({ app }, date: string) => {
  await app.setToday(date);
});

Given(/^no passphrase has been set on this device$/, async () => {
  // Every scenario starts on a fresh browser profile.
});

Given(/^a passphrase "([^"]*)" has been set on this device$/, async ({ app, page }, passphrase: string) => {
  await app.open();
  await app.setUpPassphrase(passphrase);
  await page.reload();
});

Given(/^this device holds a passphrase from before accounts were linked$/, async ({ app }) => {
  await app.seedUnlinkedProfile();
});

// A second device is a second, separate browser profile; the stand-in's "cloud" is copied across
// so this one sees what the account holds, as it would after signing in to the same account.
Given(
  /^my account was set up on another device with the passphrase "([^"]*)"$/,
  async ({ browser, page, baseURL }, passphrase: string) => {
    const other = await browser.newContext({ baseURL });
    const otherPage = await other.newPage();
    const otherApp = new App(otherPage);
    await otherApp.open();
    await otherApp.setUpPassphrase(passphrase);
    const cloud = await otherPage.evaluate((key) => localStorage.getItem(key), FAKE_CLOUD_KEY);
    await other.close();
    await page.addInitScript(
      ([key, value]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      },
      [FAKE_CLOUD_KEY, cloud ?? '{}'] as const,
    );
  },
);

When(/^I continue with Google$/, async ({ app }) => {
  await app.signIn();
});

When(/^the account's cloud storage refuses access$/, async ({ app }) => {
  await app.denyStorageAccess();
});

When(/^I cancel the Google sign-in$/, async ({ app }) => {
  await app.cancelNextSignIn();
  await app.signIn();
});

Step(/^the internet is (down|back)$/, async ({ app, page }, state: string) => {
  await app.setInternet(state === 'back');
  // A real browser announces the connection coming back; the stand-in flag can't.
  if (state === 'back') await page.evaluate(() => window.dispatchEvent(new Event('online')));
});

Then(/^my account holds only the key settings$/, async ({ app }) => {
  const profiles = await app.cloudProfiles();
  expect(profiles).toHaveLength(1);
  expect(Object.keys(profiles[0]).sort()).toEqual(['iterations', 'kdf', 'salt', 'verificationHash']);
  expect(JSON.stringify(profiles[0])).not.toContain(app.passphrase);
});

Step(/^I open the app$/, async ({ app }) => {
  await app.open();
});

Given(/^I have unlocked the app$/, async ({ app }) => {
  await app.unlock();
});

Given(/^I have unlocked the app with "([^"]*)"$/, async ({ app }, passphrase: string) => {
  app.passphrase = passphrase;
  await app.unlock();
});

Then(/^the app is still locked$/, async ({ app, page }) => {
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(app.heading('Cashflow')).toHaveCount(0);
});

When(/^I reload the page$/, async ({ page }) => {
  await page.reload();
});

Given(/^this device holds data from an older version of finoPlanner$/, async ({ app }) => {
  await app.seedOutdatedProfile();
});

When(/^the app goes to the background for (\d+) minutes$/, async ({ app }, minutes: string) => {
  await app.setVisibility('hidden');
  await app.passTime(Number(minutes), { fireTimers: false });
  await app.setVisibility('visible');
});

When(/^(\d+) minutes pass without a tap$/, async ({ app }, minutes: string) => {
  await app.passTime(Number(minutes), { fireTimers: true });
});

Then(/^the passphrase hint reads "([^"]*)"$/, async ({ page }, text: string) => {
  await expect(page.getByRole('status')).toHaveText(text);
});

Then(/^the "([^"]*)" field is marked as a "([^"]*)"$/, async ({ page }, name: string, marking: string) => {
  await expect(page.getByPlaceholder(name, { exact: true })).toHaveAttribute('autocomplete', marking);
});

Then(/^the password manager is offered the account name "([^"]*)"$/, async ({ page }, account: string) => {
  const username = page.locator('input[autocomplete="username"]');
  await expect(username).toHaveCount(1);
  await expect(username).toHaveValue(account);
});

Then(/^there is no passphrase hint$/, async ({ page }) => {
  await expect(page.getByRole('status').filter({ hasText: /\S/ })).toHaveCount(0);
});

Then(/^the page carries a content security policy that allows only its own files and Google sign-in$/, async ({ page }) => {
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  for (const directive of ["default-src 'self'", "script-src 'self'", "style-src 'self'", "connect-src 'self'", "object-src 'none'"]) {
    expect(policy).toContain(directive);
  }
  expect(policy).not.toMatch(/unsafe-inline|unsafe-eval/);
  // Besides the app's own files, only what Google sign-in through Firebase needs.
  for (const origin of policy!.match(/https:\/\/[^\s;]+/g) ?? []) {
    expect(origin).toMatch(/^https:\/\/(apis\.google\.com|\*\.googleapis\.com|[\w-]+\.firebaseapp\.com)$/);
  }
});

When(/^I reload the page and unlock the app$/, async ({ app, page }) => {
  await page.reload();
  await app.unlockWith();
});

// --- Screens and tabs ---------------------------------------------------------

Then(/^I see the "([^"]*)" screen$/, async ({ app }, name: string) => {
  await app.expectScreen(name);
});

Step(/^I open the "([^"]*)" tab$/, async ({ app }, name: string) => {
  await app.openTab(name);
});

Then(/^the "([^"]*)" tab is highlighted$/, async ({ app }, name: string) => {
  await expect(app.tab(name)).toHaveClass(/navItemActive/);
});

Then(/^the tab bar shows (.+), in that order$/, async ({ page }, list: string) => {
  await expect(page.getByRole('navigation').getByRole('button')).toHaveText(quoted(list));
});

Then(/^the tab bar stays visible$/, async ({ page }) => {
  const nav = page.getByRole('navigation');
  await expect(nav).toBeInViewport();
});

Then(/^the sheet is fully on screen$/, async ({ app }) => {
  await expect(app.sheet).toBeInViewport({ ratio: 1 });
});

Given(/^I am using a phone-sized screen$/, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
});

async function scrollsSideways(page: import('@playwright/test').Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

When(/^I open each tab in turn$/, async ({ app, page }) => {
  const sideways: string[] = [];
  for (const tab of Object.keys(TAB_HEADINGS)) {
    await app.openTab(tab);
    if (await scrollsSideways(page)) sideways.push(tab);
  }
  app.scratch.sideways = sideways;
});

Then(/^no screen scrolls sideways$/, async ({ app }) => {
  expect(app.scratch.sideways, 'tabs whose page scrolls sideways').toEqual([]);
});

Then(/^the page does not scroll sideways$/, async ({ page }) => {
  expect(await scrollsSideways(page)).toBe(false);
});

// --- Sheets -------------------------------------------------------------------

Then(/^a sheet titled "([^"]*)" opens over the screen$/, async ({ app }, title: string) => {
  await expect(app.sheetTitled(title)).toBeVisible();
});

Given(/^a sheet titled "([^"]*)" is open$/, async ({ app, page }, title: string) => {
  if (title !== 'Add transaction') throw new Error(`Don't know how to open "${title}"`);
  await app.ensureTab('Cashflow');
  await page.getByRole('button', { name: 'Add transaction' }).click();
  await expect(app.sheetTitled(title)).toBeVisible();
});

Then(/^the sheet is closed$/, async ({ app }) => {
  await app.expectSheetClosed();
});

Then(/^the sheet stays open$/, async ({ app }) => {
  await expect(app.sheet).toBeVisible();
});

When(/^I tap outside the sheet$/, async ({ app, page }) => {
  const box = await app.sheet.boundingBox();
  if (!box) throw new Error('No sheet');
  // The backdrop fills the phone frame; the sheet sits at the bottom.
  await page.mouse.click(box.x + box.width / 2, Math.max(5, box.y / 2));
});

// --- Buttons and text ---------------------------------------------------------

Step(/^I tap "([^"]*)"$/, async ({ app }, name: string) => {
  await app.tap(name);
});

Then(/^I see "([^"]*)"$/, async ({ page }, text: string) => {
  await expect(page.getByText(text).first()).toBeVisible();
});

Then(/^I do not see "([^"]*)"$/, async ({ page }, text: string) => {
  await expect(page.getByText(text)).toHaveCount(0);
});

Then(
  /^I (see|do not see) (?:a|an) ("[^"]+" (?:button|field)(?:(?:,| and| or) (?:a |an )?"[^"]+" (?:button|field))*)$/,
  async ({ app }, mode: string, list: string) => {
    for (const [, name, kind] of list.matchAll(/"([^"]+)" (button|field)/g)) {
      const scope = await app.scope();
      if (kind === 'button') {
        // Some buttons appear once the sheet has loaded its data — wait for them.
        const buttons = scope.getByRole('button', { name, exact: true });
        if (mode === 'see') await expect(buttons.first(), `"${name}" button`).toBeVisible();
        else await expect(buttons, `"${name}" button`).toHaveCount(0);
        continue;
      }
      const count =
        mode === 'see'
            ? await app.field(name).then(() => 1, () => 0)
            : Number(await app.hasField(name));
      if (mode === 'see') expect(count, `"${name}" ${kind}`).toBeGreaterThan(0);
      else expect(count, `"${name}" ${kind}`).toBe(0);
    }
  },
);

Then(/^I see one "([^"]*)" field$/, async ({ app, page }, name: string) => {
  const labels = (await app.scope()).locator('label').filter({ has: page.getByText(name, { exact: true }) });
  await expect(labels).toHaveCount(1);
});

Then(/^I see the fields (.+)$/, async ({ app }, list: string) => {
  for (const name of quoted(list)) {
    const scope = await app.scope();
    await expect(app.fieldLocator(name, scope).or(app.toggleGroup(name, scope)).first(), name).toBeVisible();
  }
});

Then(/^I see an? "([^"]*)" field showing (\d{1,2} \w+ \d{4})$/, async ({ app }, name: string, date: string) => {
  await expect(await app.field(name)).toHaveValue(isoDate(date));
});

Then(/^the "([^"]*)" button is (disabled|enabled)$/, async ({ app }, name: string, state: string) => {
  const button = await app.button(name);
  if (state === 'disabled') await expect(button).toBeDisabled();
  else await expect(button).toBeEnabled();
});

// --- Fields -------------------------------------------------------------------

Step(/^I fill "([^"]*)" with "([^"]*)"$/, async ({ app }, name: string, value: string) => {
  await app.fill(name, value);
});

Step(/^I choose "([^"]*)" for "([^"]*)"$/, async ({ app }, option: string, name: string) => {
  await app.choose(name, option);
});

Step(/^I change "([^"]*)" to "([^"]*)"$/, async ({ app }, name: string, value: string) => {
  await app.set(name, value);
});

Step(/^I pick (\d{1,2} \w+ \d{4}) in "([^"]*)"$/, async ({ app }, date: string, name: string) => {
  await app.fill(name, isoDate(date));
});

Then(/^the "([^"]*)" field shows "([^"]*)"$/, async ({ app }, name: string, value: string) => {
  await expect(await app.field(name)).toHaveValue(value);
});

Then(/^the "([^"]*)" field shows (\d{1,2} \w+ \d{4})$/, async ({ app }, name: string, date: string) => {
  await expect(await app.field(name)).toHaveValue(isoDate(date));
});

Then(/^the "([^"]*)" field is empty$/, async ({ app }, name: string) => {
  await expect(await app.field(name)).toHaveValue('');
});

Then(/^the "([^"]*)" field is disabled$/, async ({ app }, name: string) => {
  const scope = await app.scope();
  const control = await app.controlOrToggle(name, scope);
  if (control) await expect(control).toBeDisabled();
  else for (const option of await app.toggleGroup(name, scope).getByRole('button').all()) await expect(option).toBeDisabled();
});

Then(/^"([^"]*)" is selected for "([^"]*)"$/, async ({ app }, option: string, name: string) => {
  const select = await app.controlOrToggle(name, await app.scope());
  if (select && (await select.evaluate((el) => el.tagName)) === 'SELECT') {
    const text = await select.evaluate((el) => (el as HTMLSelectElement).selectedOptions[0]?.textContent?.trim() ?? '');
    expect(text).toBe(option);
  } else {
    expect(await app.selectedToggle(name)).toBe(option);
  }
});

Then(/^the "([^"]*)" choices are exactly (.+)$/, async ({ app }, name: string, list: string) => {
  await expect(app.toggleGroup(name, await app.scope()).getByRole('button')).toHaveText(quoted(list));
});

// --- Home screen ----------------------------------------------------------------

Then(/^the page has a home-screen name "([^"]*)" and a full-screen display$/, async ({ page }, name) => {
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', name);
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
  const manifest = await (await page.request.get(await page.locator('link[rel="manifest"]').evaluate((l) => (l as HTMLLinkElement).href))).json();
  expect(manifest.name).toBe(name);
  expect(manifest.display).toBe('standalone');
});

Then(/^the page has a home-screen icon that loads$/, async ({ page }) => {
  const href = await page.locator('link[rel="apple-touch-icon"]').evaluate((l) => (l as HTMLLinkElement).href);
  const response = await page.request.get(href);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('image/png');
});
