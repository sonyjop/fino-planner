# finoPlanner — feature files

These `.feature` files are the behaviour contract for finoPlanner, written as user
stories in Gherkin. Every step is something a person does or sees on screen. They are
meant to run end to end with Playwright (`playwright-bdd`) against the real app, after
every change, major or minor.

## Conventions

- **Fresh device per scenario.** Every scenario starts with empty storage. Background
  steps set "today" and unlock the app through the UI.
- **Sign-in is a stand-in.** The e2e build (`--mode e2e`) replaces Google with a fixed test
  account whose cloud lives in browser storage; `Given the internet is down` cuts it off.
  `Given my account was set up on another device with the passphrase "…"` sets one up in a
  separate browser profile and carries its cloud across. Steps that set up or unlock a fresh
  device tap "Continue with Google" themselves.
- **Today is fixed.** `Given today is 2 November 2026` pins the browser clock, so month,
  financial-year and "next due" figures are deterministic. A scenario may set a different
  date; the app then reloads and is unlocked again.
- **On-screen wording in quotes.** Quoted text is exactly what the screen shows: button
  labels, headings, messages and amounts (e.g. "Mark completed", "₹24,000").
- **Amounts.** Full amounts are written as shown on screen (`₹24,000`). Summary tables use
  compact amounts, so steps about table cells give plain numbers (`1,000`) and compare by
  value.
- **Data set-up goes through the UI.** Steps such as `Given these recurring rules exist:`
  and `Given these transactions exist:` fill the real forms. Columns:
  - Rules: `Name | Type | Amount | Sub-category | Repeats | Day | Month | Start date | End date | Paid with`
  - Transactions: `Title | Type | Amount | Sub-category | Date | Status | Paid with`
  - Optional columns may be left out. `Sub-category` is written as the picker shows it,
    `Category › Sub-category`. `Paid with` is an instrument as listed, e.g. `HDFC Regalia ••4321`.
  - A transaction with Status `Completed` is created directly as completed (nothing planned).
- **Time passing.** `When 10 minutes pass without a tap` moves the fixed clock on and runs the
  app's timers once; `When the app goes to the background for 5 minutes` hides the page, moves
  the clock on and shows it again. Both need "today" set first. Any Content Security Policy
  violation fails the scenario.
- **Dates.** Sentences use `2 November 2026`; table cells use ISO `2026-11-02`.
  `When I go to <Month Year>` opens the Cashflow tab on that month.
- **Known failures are intended.** Where the UI falls short of the behaviour described,
  the scenario states the intended behaviour and fails until the app is fixed.
- **Tags.**
  - `@unit` — the behaviour can't be reached through the UI (e.g. corrupt data). It is
    covered by unit tests; Playwright skips it.
  - `@dev-server` — also run against the Vite dev server, whose React StrictMode starts
    everything twice. It catches start-up races that production hits only rarely.
- **Split payments in set-up.** `Given "<title>", planned at <amount>, was paid <amount> with
  "<instrument>" and <amount> with "<instrument>"` adds a planned expense under Lifestyle ›
  Dining Out on 10 November 2026, planned with the first instrument, then completes it with
  those two payments.

## Coverage

| Feature file | Screens and sheets |
|---|---|
| `auth.feature` | Sign-in, set-up and unlock screen |
| `app-navigation.feature` | Tab bar, bottom sheets |
| `cashflow-dashboard.feature` | Cashflow tab |
| `transactions.feature` | Transaction sheet |
| `recurring-rules-ui.feature` | Rules tab, rule sheet (read side, history) |
| `recurring-rules-lifecycle.feature` | Rule sheet (create, revise, pause, cancel, delete) |
| `recurring-rules-materialization.feature` | Rule occurrences in Cashflow |
| `master-data.feature` | Master Data tab, category and instrument sheets, pickers |
| `annual-summary.feature` | Summary tab |
