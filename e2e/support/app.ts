import { expect, type Locator, type Page } from '@playwright/test';
import { createBdd, test as base } from 'playwright-bdd';
import { APP_SLUG } from '../../src/config/app';
import { FAKE_CANCEL_KEY, FAKE_CLOUD_KEY, FAKE_DENIED_KEY, FAKE_OFFLINE_KEY } from '../../src/services/identity/fakeKeys';

export const DEFAULT_PASSPHRASE = 'correct horse';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "2 November 2026" -> "2026-11-02". */
export function isoDate(text: string): string {
  const [day, monthName, year] = text.trim().split(/\s+/);
  const month = MONTHS.indexOf(monthName) + 1;
  if (!month) throw new Error(`Not a date: ${text}`);
  return `${year}-${String(month).padStart(2, '0')}-${String(Number(day)).padStart(2, '0')}`;
}

/** "November 2026" -> { year: 2026, month: 11 }. */
export function monthYear(text: string): { year: number; month: number } {
  const [monthName, year] = text.trim().split(/\s+/);
  const month = MONTHS.indexOf(monthName) + 1;
  if (!month) throw new Error(`Not a month: ${text}`);
  return { year: Number(year), month };
}

/** "1,200" -> 1200. */
export function plainNumber(text: string): number {
  return Number(text.replace(/,/g, ''));
}

/** Displayed rupees, full or compact ("₹12,000", "-₹1.2K", "₹2.9L", "₹800.0") -> number. */
export function rupees(text: string): number {
  const t = text.trim().replace(/[\s,]/g, '');
  const negative = t.startsWith('-') || t.startsWith('−');
  const m = t.replace(/^[-−]/, '').replace('₹', '').match(/^([\d.]+)(K|L|Cr)?$/);
  if (!m) throw new Error(`Not an amount: ${text}`);
  const scale = { K: 1e3, L: 1e5, Cr: 1e7 }[m[2] as 'K' | 'L' | 'Cr'] ?? 1;
  return (negative ? -1 : 1) * Number(m[1]) * scale;
}

export function quoted(text: string): string[] {
  return [...text.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type Row = Record<string, string>;

// Passphrase set-up and unlock run 600,000 PBKDF2 iterations, which takes much longer than the
// usual 5 s wait when a full parallel run loads the browser.
const KEY_DERIVATION_WAIT = 20_000;
const UNLOCK_RETRY_WINDOW = 45_000;

/**
 * Drives finoPlanner the way a person does: through tabs, sheets, labelled fields and
 * visible text. Data set-up goes through the same forms (features/README.md).
 */
export class App {
  passphrase = DEFAULT_PASSPHRASE;
  scratch: Record<string, unknown> = {};
  /** The browser's fixed "now", in ms; set by `setToday`. */
  private now: number | null = null;

  constructor(readonly page: Page) {}

  /** The browser's fixed "now" in ms, or null before `setToday`. */
  get clockNow(): number | null {
    return this.now;
  }

  // --- Launch and lock -------------------------------------------------------

  get loaded(): boolean {
    return this.page.url().startsWith('http');
  }

  async open(): Promise<void> {
    await this.page.goto('/');
  }

  get signInButton(): Locator {
    return this.page.getByRole('button', { name: 'Continue with Google', exact: true });
  }

  /** Taps "Continue with Google"; the e2e build answers as a fixed test account. */
  async signIn(): Promise<void> {
    await this.signInButton.click();
  }

  /** Cuts or restores the stand-in's connection to the account, as if the internet went down. */
  async setInternet(up: boolean): Promise<void> {
    await this.page.evaluate(
      ([key, down]) => (down ? localStorage.setItem(key, '1') : localStorage.removeItem(key)),
      [FAKE_OFFLINE_KEY, up ? '' : 'down'],
    );
  }

  /** The account's cloud storage turns every lookup away, as when its rules aren't published. */
  async denyStorageAccess(): Promise<void> {
    await this.page.evaluate((key) => localStorage.setItem(key, '1'), FAKE_DENIED_KEY);
  }

  /** The next sign-in is closed by the person before it finishes. */
  async cancelNextSignIn(): Promise<void> {
    await this.page.evaluate((key) => localStorage.setItem(key, '1'), FAKE_CANCEL_KEY);
  }

  /** What the account holds in the cloud: the stand-in keeps it in browser storage. */
  async cloudProfiles(): Promise<Record<string, unknown>[]> {
    const stored = await this.page.evaluate((key) => localStorage.getItem(key), FAKE_CLOUD_KEY);
    return Object.values(JSON.parse(stored ?? '{}')) as Record<string, unknown>[];
  }

  async setUpPassphrase(passphrase: string): Promise<void> {
    this.passphrase = passphrase;
    await expect(this.signInButton.or(this.page.getByPlaceholder('Passphrase', { exact: true }))).toBeVisible();
    if (await this.signInButton.isVisible()) await this.signIn();
    await this.page.getByPlaceholder('Passphrase', { exact: true }).fill(passphrase);
    await this.page.getByPlaceholder('Confirm passphrase', { exact: true }).fill(passphrase);
    await this.page.getByRole('button', { name: 'Create passphrase' }).click();
    await this.expectScreen('Cashflow', KEY_DERIVATION_WAIT);
  }

  async unlockWith(passphrase = this.passphrase): Promise<void> {
    await this.page.getByPlaceholder('Passphrase', { exact: true }).fill(passphrase);
    await this.page.getByRole('button', { name: 'Unlock', exact: true }).click();
    await this.expectScreen('Cashflow', KEY_DERIVATION_WAIT);
  }

  /**
   * Sets up a passphrase on a fresh device, or unlocks an existing one. Retried as a whole:
   * the dev server reloads the page once after its first-visit dependency optimisation,
   * which can swap the screen between looking and acting.
   */
  async unlock(): Promise<void> {
    if (!this.loaded) await this.open();
    const create = this.page.getByRole('button', { name: 'Create passphrase' });
    const unlock = this.page.getByRole('button', { name: 'Unlock', exact: true });
    await expect(async () => {
      if (await this.heading('Cashflow').isVisible()) return;
      if (await this.signInButton.isVisible()) await this.signIn();
      await expect(create.or(unlock)).toBeVisible({ timeout: 2_000 });
      if (await create.isVisible()) await this.setUpPassphrase(this.passphrase);
      else await this.unlockWith();
    }).toPass({ timeout: UNLOCK_RETRY_WINDOW });
  }

  async setToday(dateText: string): Promise<void> {
    this.now = Date.parse(`${isoDate(dateText)}T10:00:00+05:30`);
    await this.page.clock.setFixedTime(this.now);
    // Stores read "now" when the app starts, so a running app restarts on the new day.
    if (this.loaded) {
      await this.page.reload();
      await this.unlock();
    }
  }

  /** Moves the fixed clock on; with `fireTimers`, timers due in that span run once at the new time. */
  async passTime(minutes: number, { fireTimers }: { fireTimers: boolean }): Promise<void> {
    if (this.now === null) throw new Error('Set "today" before letting time pass');
    this.now += minutes * 60_000;
    await this.page.clock.setFixedTime(this.now);
    if (fireTimers) await this.page.clock.fastForward(minutes * 60_000);
  }

  /** Fires `visibilitychange` as if the app went to (or came back from) the background. */
  async setVisibility(state: 'hidden' | 'visible'): Promise<void> {
    await this.page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
      // After this call returns: a lock reloads the page, which would cut the call short.
      setTimeout(() => document.dispatchEvent(new Event('visibilitychange')), 0);
    }, state);
  }

  /** Stores a passphrase profile in the shape used before the 600,000-iteration key (Build F1a). */
  async seedOutdatedProfile(): Promise<void> {
    await this.seedProfile({ id: 'default', salt: 'c2FsdA==', verificationHash: 'aGFzaA==' });
  }

  /** Stores a profile with today's key settings but no linked account, as before Build F1b. */
  async seedUnlinkedProfile(): Promise<void> {
    await this.seedProfile({
      id: 'default',
      kdf: 'PBKDF2-SHA256',
      iterations: 600_000,
      salt: 'c2FsdA==',
      verificationHash: 'aGFzaA==',
    });
  }

  private async seedProfile(record: Record<string, unknown>): Promise<void> {
    await this.open();
    await expect(this.signInButton).toBeVisible();
    await this.page.evaluate(
      ([name, profile]) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open(name);
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const tx = request.result.transaction('authConfig', 'readwrite');
            tx.objectStore('authConfig').put(profile);
            tx.oncomplete = () => {
              request.result.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
        }),
      [APP_SLUG, record] as const,
    );
  }

  // --- Screens, tabs and sheets ----------------------------------------------

  heading(name: string): Locator {
    return this.page.getByRole('heading', { level: 1, name, exact: true });
  }

  async expectScreen(name: string, timeout?: number): Promise<void> {
    await expect(this.heading(name)).toBeVisible({ timeout });
  }

  tab(name: string): Locator {
    return this.page.getByRole('navigation').getByRole('button', { name, exact: true });
  }

  async openTab(name: string): Promise<void> {
    await this.tab(name).click();
    const heading = { Cashflow: 'Cashflow', Rules: 'Recurring Rules', 'Master Data': 'Master Data', Summary: 'Annual Summary', Settings: 'Settings' }[name];
    if (heading) await this.expectScreen(heading);
    if (name === 'Cashflow') await this.settled();
  }

  async ensureTab(name: string): Promise<void> {
    const heading = { Cashflow: 'Cashflow', Rules: 'Recurring Rules', 'Master Data': 'Master Data', Summary: 'Annual Summary', Settings: 'Settings' }[name]!;
    if (!(await this.heading(heading).isVisible())) await this.openTab(name);
  }

  get sheet(): Locator {
    return this.page.getByRole('dialog');
  }

  sheetTitled(title: string): Locator {
    return this.page.getByRole('dialog', { name: title, exact: true });
  }

  async expectSheetClosed(): Promise<void> {
    await expect(this.sheet).toHaveCount(0);
  }

  /** The open sheet if there is one, else the page. */
  async scope(): Promise<Locator> {
    return (await this.sheet.count()) > 0 ? this.sheet : this.page.locator('body');
  }

  /** Waits until Cashflow has finished loading the month it shows. */
  async settled(): Promise<void> {
    const screen = this.page.locator('[aria-busy]').filter({ has: this.heading('Cashflow') });
    if (await screen.count()) await expect(screen).toHaveAttribute('aria-busy', 'false');
  }

  // --- Fields ----------------------------------------------------------------

  /** A form control by its visible label, aria-label or placeholder — without waiting. */
  fieldLocator(name: string, scope: Locator): Locator {
    const byLabel = scope
      .locator('label')
      .filter({ has: this.page.getByText(name, { exact: true }) })
      .locator('input, select, textarea');
    const byAria = scope.locator(`input[aria-label="${name}"], select[aria-label="${name}"], textarea[aria-label="${name}"]`);
    return byLabel.or(byAria).or(scope.getByPlaceholder(name, { exact: true })).first();
  }

  /** Waits for a form control to appear, as a person would wait for the screen to render. */
  async field(name: string, scope?: Locator, timeout = 5_000): Promise<Locator> {
    const control = this.fieldLocator(name, scope ?? (await this.scope()));
    try {
      await control.waitFor({ state: 'attached', timeout });
    } catch {
      throw new Error(`No field "${name}"`);
    }
    return control;
  }

  async hasField(name: string): Promise<boolean> {
    return (await this.fieldLocator(name, await this.scope()).count()) > 0;
  }

  /** The labelled form control, or undefined when the label holds a ToggleGroup instead. */
  async controlOrToggle(name: string, scope: Locator): Promise<Locator | undefined> {
    const control = this.fieldLocator(name, scope);
    const toggle = this.toggleGroup(name, scope).getByRole('button').first();
    await control.or(toggle).first().waitFor({ state: 'attached' });
    return (await control.count()) ? control : undefined;
  }

  /**
   * One option of a ToggleGroup, by its text. The group sits inside its <label>, which gives
   * the first button the label's name ("Type Income Expense"), so role+name can't find it.
   */
  toggleOption(name: string, option: string, scope: Locator): Locator {
    return this.toggleGroup(name, scope).getByRole('button').filter({ hasText: new RegExp(`^${escapeRegExp(option)}$`) });
  }

  /** The toggle buttons of a labelled ToggleGroup (Type, Status, Duration). */
  toggleGroup(name: string, scope: Locator): Locator {
    return scope.locator('label').filter({ has: this.page.getByText(name, { exact: true }) });
  }

  async fill(name: string, value: string): Promise<void> {
    await (await this.field(name)).fill(value);
  }

  /** Picks an option in a select (incl. "Category › Sub-category") or a toggle button. */
  async choose(name: string, option: string): Promise<void> {
    const scope = await this.scope();
    const control = await this.controlOrToggle(name, scope);
    if (control && (await control.evaluate((el) => el.tagName)) === 'SELECT') {
      await control.selectOption(await this.optionValue(control, option));
      return;
    }
    await this.toggleOption(name, option, scope).click();
  }

  async optionValue(select: Locator, option: string): Promise<string> {
    const [group, label] = option.includes(' › ') ? option.split(' › ') : [undefined, option];
    const value = await select.evaluate(
      (el, { group, label }) => {
        const options = [...(el as HTMLSelectElement).options].filter((o) => {
          const text = o.textContent?.trim().replace(/ \(archived\)$/, '');
          const parent = o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : undefined;
          return text === label && (!group || parent === group);
        });
        return options[0]?.value;
      },
      { group, label },
    );
    if (value === undefined) throw new Error(`No option "${option}"`);
    return value;
  }

  /** Sets any field: text, date, select or toggle. */
  async set(name: string, value: string): Promise<void> {
    const control = await this.controlOrToggle(name, await this.scope());
    if (control && (await control.evaluate((el) => el.tagName)) === 'INPUT') await control.fill(value);
    else await this.choose(name, value);
  }

  async selectedToggle(name: string): Promise<string> {
    const active = this.toggleGroup(name, await this.scope()).locator('button[class*="Active"]');
    return (await active.innerText()).trim();
  }

  // --- Buttons and text ------------------------------------------------------

  async button(name: string): Promise<Locator> {
    const scope = await this.scope();
    const exact = scope.getByRole('button', { name, exact: true });
    if (await exact.count()) return exact.first();
    return scope.getByRole('button', { name }).first();
  }

  async tap(name: string): Promise<void> {
    await (await this.button(name)).click();
  }

  // --- Cashflow --------------------------------------------------------------

  /** The open tab's list panel. Only one is on screen, so open the tab first (showSection). */
  section(name: 'Upcoming' | 'Completed'): Locator {
    return this.page.getByRole('tabpanel', { name: new RegExp(`^${name}`) });
  }

  cashflowTab(name: 'Upcoming' | 'Completed'): Locator {
    return this.page.getByRole('tab', { name: new RegExp(`^${name}`) });
  }

  /** Opens the Upcoming or Completed tab if it isn't the open one. */
  async showSection(name: 'Upcoming' | 'Completed'): Promise<void> {
    await this.ensureTab('Cashflow');
    const tab = this.cashflowTab(name);
    if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }

  /** Row titles in a Cashflow section, top to bottom. */
  async titles(section: 'Upcoming' | 'Completed'): Promise<string[]> {
    await this.showSection(section);
    await this.settled();
    const rows = this.section(section).getByRole('button');
    return (await rows.allInnerTexts()).map((t) => t.split('\n')[0].trim());
  }

  /** A transaction row by title, in a given section or either. */
  async row(title: string, section?: 'Upcoming' | 'Completed'): Promise<Locator> {
    await this.ensureTab('Cashflow');
    const sections = section ? [section] : (['Upcoming', 'Completed'] as const);
    for (const name of sections) {
      await this.showSection(name);
      await this.settled();
      const rows = this.section(name).getByRole('button');
      const texts = await rows.allInnerTexts();
      const index = texts.findIndex((t) => t.split('\n')[0].trim() === title);
      if (index >= 0) return rows.nth(index);
    }
    throw new Error(`No "${title}" row${section ? ` under ${section}` : ''}`);
  }

  monthLabel(): Locator {
    return this.page.getByText(new RegExp(`^(${MONTHS.join('|')}) \\d{4}$`));
  }

  async goToMonth(text: string): Promise<void> {
    await this.ensureTab('Cashflow');
    const target = monthYear(text);
    for (let i = 0; i < 240; i++) {
      const shown = monthYear(await this.monthLabel().innerText());
      const diff = target.year * 12 + target.month - (shown.year * 12 + shown.month);
      if (diff === 0) break;
      await this.page.getByRole('button', { name: diff > 0 ? 'Next month' : 'Previous month' }).click();
    }
    await expect(this.monthLabel()).toHaveText(text);
    await this.settled();
  }

  async card(title: 'Income' | 'Expenses'): Promise<string[]> {
    const card = this.page.getByText(title, { exact: true }).first().locator('xpath=..');
    return (await card.innerText()).split('\n').map((l) => l.trim()).filter(Boolean);
  }

  // --- Data set-up through the UI --------------------------------------------

  /** Runs a set-up action, then returns to the tab that was showing (set-up is invisible to the story). */
  async thenReturn(action: () => Promise<void>): Promise<void> {
    const tabs = { Cashflow: 'Cashflow', 'Recurring Rules': 'Rules', 'Master Data': 'Master Data', 'Annual Summary': 'Summary', Settings: 'Settings' };
    let current: string | undefined;
    for (const [heading, tab] of Object.entries(tabs)) if (await this.heading(heading).isVisible()) current = tab;
    await action();
    if (current) await this.ensureTab(current);
  }

  async addTransaction(row: Row): Promise<void> {
    await this.ensureTab('Cashflow');
    await this.page.getByRole('button', { name: 'Add transaction' }).click();
    await expect(this.sheetTitled('Add transaction')).toBeVisible();
    await this.fill('Title', row.Title);
    await this.choose('Status', row.Status === 'Completed' ? 'Completed' : 'Planned');
    await this.fill('Amount', String(plainNumber(row.Amount)));
    await this.choose('Sub-category', row['Sub-category']);
    if (row.Type) await this.choose('Type', row.Type);
    if (row.Date) await this.fill('Due Date', row.Date);
    if (row['Paid with']) await this.choose('Paid with', row['Paid with']);
    await this.tap('Save');
    await this.expectSheetClosed();
  }

  async addRule(row: Row): Promise<void> {
    await this.ensureTab('Rules');
    await this.tap('+ Add recurring rule');
    await expect(this.sheetTitled('Add recurring rule')).toBeVisible();
    await this.fill('Rule Name', row.Name);
    await this.fill('Amount', String(plainNumber(row.Amount)));
    await this.choose('Sub-category', row['Sub-category']);
    if (row['Paid with']) await this.choose('Paid with', row['Paid with']);
    if (row.Type) await this.choose('Type', row.Type);
    if (row.Repeats) await this.choose('Repeats', row.Repeats);
    if (row.Day) await this.fill('Day of Month', row.Day);
    if (row.Month && row.Repeats === 'Quarterly') await this.choose('Start Month (fires every 3rd month from here)', row.Month);
    if (row.Month && row.Repeats === 'Yearly') await this.choose('Month', row.Month);
    if (row['Start date']) await this.fill('Start Date', row['Start date']);
    if (row['End date']) {
      await this.choose('Duration', 'Has an end date');
      await this.fill('End Date', row['End date']);
    }
    await this.tap('Add rule');
    await this.expectSheetClosed();
  }

  async addInstrument(row: Row): Promise<void> {
    await this.ensureTab('Master Data');
    await this.page.getByRole('button', { name: `Add instrument to ${row['Payment mode']}`, exact: true }).click();
    await this.fill('Nickname', row.Nickname);
    if (row['Last 4']) await this.fill('Last 4 digits (optional)', row['Last 4']);
    await this.tap('Add instrument');
    await this.expectSheetClosed();
  }

  /** Records a use of a sub-category or instrument, then deletes the entry again. */
  async useOnce(subCategory: string, paidWith?: string): Promise<void> {
    const title = `Used once ${Math.random().toString(36).slice(2, 7)}`;
    await this.goToMonth('November 2026');
    await this.addTransaction({ Title: title, Amount: '1', 'Sub-category': subCategory, Date: '2026-11-28', 'Paid with': paidWith ?? '' });
    await (await this.row(title)).click();
    await this.tap('Delete');
    await this.tap('Delete permanently');
    await this.expectSheetClosed();
  }

  /** The first sub-category of a category, as "Category › Sub-category". */
  async firstSubCategory(category: string): Promise<string> {
    await this.ensureTab('Cashflow');
    await this.page.getByRole('button', { name: 'Add transaction' }).click();
    const select = await this.field('Sub-category');
    const label = await select.locator(`optgroup[label="${category}"] option`).first().innerText();
    await this.tap('Close');
    return `${category} › ${label.replace(/ \(archived\)$/, '')}`;
  }

  async occurrence(monthText: string, rule: string): Promise<void> {
    await this.goToMonth(monthText);
    await (await this.row(rule, 'Upcoming')).click();
  }

  async completeOccurrence(monthText: string, rule: string, opts: { actual?: string; date?: string } = {}): Promise<void> {
    await this.occurrence(monthText, rule);
    await this.choose('Status', 'Completed');
    if (opts.actual) await this.fill('Actual amount', String(plainNumber(opts.actual)));
    if (opts.date) await this.fill('Due Date', isoDate(opts.date));
    await this.tap('Save');
    await this.expectSheetClosed();
  }

  /** A planned expense, then completed with several payments (features/README.md). */
  async paySplit(title: string, planned: string, payments: { amount: string; with: string }[]): Promise<void> {
    await this.thenReturn(async () => {
      await this.goToMonth('November 2026');
      await this.addTransaction({
        Title: title, Amount: planned, 'Sub-category': 'Lifestyle › Dining Out', Date: '2026-11-10', 'Paid with': payments[0].with,
      });
      await (await this.row(title, 'Upcoming')).click();
      await this.choose('Status', 'Completed');
      for (let i = 1; i < payments.length; i++) await this.tap('+ Add another instrument');
      for (const [i, payment] of payments.entries()) {
        await this.choose(`Paid with ${i + 1}`, payment.with);
        await this.fill(`Amount ${i + 1}`, String(plainNumber(payment.amount)));
      }
      await this.tap('Save');
      await this.expectSheetClosed();
    });
  }

  async skipOccurrence(monthText: string, rule: string): Promise<void> {
    await this.occurrence(monthText, rule);
    await this.tap('Skip this month');
    await this.expectSheetClosed();
  }

  async completeTransaction(title: string, actual: string): Promise<void> {
    await (await this.row(title, 'Upcoming')).click();
    await this.choose('Status', 'Completed');
    await this.fill('Actual amount', String(plainNumber(actual)));
    await this.tap('Save');
    await this.expectSheetClosed();
  }

  // --- Rules -----------------------------------------------------------------

  ruleRows(): Locator {
    return this.page.getByRole('button').filter({ hasText: 'Last:' });
  }

  ruleRow(name: string): Locator {
    return this.ruleRows().filter({ hasText: new RegExp(`^${escapeRegExp(name)} v\\d+`) });
  }

  async ruleNames(): Promise<string[]> {
    return (await this.ruleRows().allInnerTexts()).map((t) => t.match(/^(.*?) v\d+/s)?.[1].trim() ?? t);
  }

  async openRule(name: string): Promise<void> {
    await this.ensureTab('Rules');
    await this.ruleRow(name).first().click();
    await expect(this.sheet).toBeVisible();
  }

  async ruleAction(name: string, action: string): Promise<void> {
    await this.openRule(name);
    await this.tap(action);
    await this.expectSheetClosed();
  }

  async reviseRule(name: string, changes: Record<string, string>): Promise<void> {
    await this.openRule(name);
    for (const [field, value] of Object.entries(changes)) await this.set(field, value);
    await this.tap('Save rule');
    await this.expectSheetClosed();
  }

  // --- Master Data -----------------------------------------------------------

  categoryCard(name: string): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^${escapeRegExp(name)}\\s*(\\d+ sub-categor|Archived)`) });
  }

  async openCategory(name: string): Promise<void> {
    await this.ensureTab('Master Data');
    await this.categoryCard(name).click();
    await expect(this.sheet).toBeVisible();
  }

  paymentMode(name: string): Locator {
    return this.page.getByRole('button', { name: `Add instrument to ${name}`, exact: true }).locator('xpath=../..');
  }

  async instruments(mode: string): Promise<string[]> {
    // "Amex ••1005" + an "Archived" tag element -> "Amex ••1005 Archived".
    return (await this.paymentMode(mode).locator('ul button').allInnerTexts()).map((t) =>
      t.replace(/\s*Archived$/, ' Archived').replace(/\s+/g, ' ').trim(),
    );
  }

  subCategoryList(heading: 'Sub-categories' | 'Archived'): Locator {
    return this.sheet.getByRole('heading', { name: heading, exact: true }).locator('xpath=following-sibling::ul[1]');
  }

  subCategoryItem(name: string): Locator {
    return this.sheet.locator('li').filter({ has: this.page.getByText(name, { exact: true }) });
  }

  // --- Summary ---------------------------------------------------------------

  headerCell(text: string): Locator {
    return this.page.locator('th', { hasText: new RegExp(`^\\s*${escapeRegExp(text)}\\s*$`) });
  }

  monthTable(): Locator {
    return this.page.getByRole('table', { name: 'Monthwise split' });
  }

  monthRow(label: string): Locator {
    // Month rows are role="button", which hides their <th> from the accessibility tree.
    return this.monthTable().locator('tbody tr').filter({ has: this.headerCell(label) });
  }

  /** [income plan, income done, expense plan, expense done, net plan, net done] as shown. */
  async monthCells(label: string): Promise<string[]> {
    return (await this.monthRow(label).locator('td').allInnerTexts()).map((t) => t.trim());
  }

  totalsTable(): Locator {
    return this.page.getByRole('table', { name: 'Yearly totals' });
  }

  async totals(row: 'Income' | 'Expense' | 'Net'): Promise<string[]> {
    const tr = this.totalsTable().locator('tr').filter({ has: this.headerCell(row) });
    return (await tr.locator('td').allInnerTexts()).map((t) => t.trim());
  }

  categoryTable(type: 'Income' | 'Expense'): Locator {
    return this.page.getByRole('table', { name: `${type} by category` });
  }

  async categoryRows(type: 'Income' | 'Expense'): Promise<string[][]> {
    const rows = this.categoryTable(type).locator('tbody tr');
    const out: string[][] = [];
    for (let i = 0; i < (await rows.count()); i++) {
      const tr = rows.nth(i);
      out.push([(await tr.locator('th').innerText()).trim(), ...(await tr.locator('td').allInnerTexts()).map((t) => t.trim())]);
    }
    return out;
  }
}

export const test = base.extend<{ app: App }>({
  app: async ({ page }, use) => {
    // Builds carry a Content Security Policy; anything it blocks fails the scenario.
    const violations: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) violations.push(message.text());
    });
    await use(new App(page));
    expect(violations, 'Content Security Policy violations').toEqual([]);
  },
});

export const { Given, When, Then, Step } = createBdd(test);
