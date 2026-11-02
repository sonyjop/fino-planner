# Test Automation Summary — UI end to end

Date: 2026-11-02. Scope: every Gherkin feature in `_bmad-output/planning-artifacts/features/`,
run through the real app in Chrome with Playwright + playwright-bdd.

## How to run

```bash
npm run e2e          # bddgen + playwright test (builds the app, serves it, runs 212 tests, ~16 min)
npm run e2e:report   # open the HTML report (traces and screenshots for failures)
npx playwright test -g "Adding an income"   # one scenario
```

## What was built

| Path | Role |
|---|---|
| `playwright.config.ts` | Feature location, `@unit` excluded, phone viewport (390×844), en-IN, Asia/Kolkata, installed Chrome |
| `e2e/support/app.ts` | Page helper: tabs, sheets, labelled fields, Cashflow rows, rules, Master Data, Summary tables; set-up through the real forms |
| `e2e/steps/*.steps.ts` | Step definitions: common, data set-up, cashflow, rules, master data, summary |
| `e2e/tsconfig.json` | Typecheck for the e2e code |

- **Fresh device per scenario.** Each test gets a new browser context, so storage starts empty.
- **Fixed "today".** Playwright's clock pins today to 2 November 2026, unless a scenario says otherwise.
- **Production build.** The app is served with `vite build --mode e2e` + `vite preview`, so tests see what users get. Dev mode's StrictMode double-runs effects (see finding 3).
- **Installed Chrome.** Playwright's bundled Chromium doesn't support macOS 13, so the suite drives the installed Chrome (`channel: 'chrome'`).
- **Small app change for testability.** `CashflowScreen` now sets `aria-busy` while a month loads. Without it, a test could read the previous month's list.

## Results

| Feature | Tests | Passed | Failed |
|---|---|---|---|
| auth | 10 | 10 | 0 |
| app-navigation | 11 | 10 | 1 |
| cashflow-dashboard | 19 | 19 | 0 |
| transactions | 21 | 21 | 0 |
| recurring-rules-ui | 19 | 19 | 0 |
| recurring-rules-lifecycle | 28 | 28 | 0 |
| recurring-rules-materialization | 25 | 25 | 0 |
| master-data | 43 | 42 | 1 |
| annual-summary | 36 | 36 | 0 |
| **Total** | **212** | **210** | **2** |

Scenario Outlines expand into one test per example. The 2 scenarios tagged `@unit` are excluded, because the UI can't reach their state (corrupt data); unit tests cover them.

## Findings (usability / UI)

Failing scenarios. They describe intended behaviour and will pass once the app is fixed:

1. **The tab bar scrolls off a long screen** (`app-navigation` › "The app fits a phone screen").
   - `.shell` has `min-height: 100dvh` but no height limit, so the page grows and the in-flow bottom nav moves below the fold.
   - Fix: limit the shell's height (or make the nav sticky) so only `.content` scrolls.
2. **Wrong grammar in the duplicate-instrument error** (`master-data` › "Instrument nicknames must be unique…").
   - The screen shows "A instrument with this name already exists in Credit Card".
   - The cause is `itemNoun()` in `MetadataService` combined with a fixed "A".

Found while running. There is no failing scenario for these:

3. **First-run seeding isn't atomic.**
   - `ensureSeeded()` checks and then writes outside a transaction. In dev, StrictMode runs the load effect twice, so all Master Data is seeded twice (two of every category and payment mode).
   - In production the same race fires if two tabs open the app for the first time.
   - Fix: seed inside one Dexie read-write transaction, or share a single in-flight promise.
4. **Toggle groups are mislabelled for assistive tech.**
   - The Type, Status and Duration toggles sit inside their `<label>`, so the label names the first button ("Type Income Expense"). Tapping the label text selects the first option.
   - The toggle buttons also don't expose `aria-pressed`, so the selected option isn't announced.
5. **Summary month rows have `role="button"`.** This hides their row headers from screen readers.

Seen in the code. Not encoded as scenarios, because the intended behaviour is your call:

6. Saving a rule with no changes still creates a new version.
7. Renaming a rule, or changing its sub-category or type, cancels the old rule everywhere. The new rule starts from today, so the current month's and past months' uncompleted planned occurrences disappear, including from the Annual Summary.
8. Deleting a transaction or a rule asks for no confirmation.
9. Deferred: new entries pre-select "Housing › House Rent" (`deferred-work.md`).

Withdrawn: compact amounts showing ".0" (e.g. "₹1.0K"). That was a Node formatting artefact; Chrome shows "₹1K", and the scenario passes.

## Checklist

- [x] E2E tests generated for every feature; there are no API endpoints.
- [x] Standard Playwright APIs, with semantic locators (role, label, text). The only test id is the existing `total-categories`.
- [x] Happy paths, plus validation and error cases (passphrase rules, duplicate names, card numbers, required fields).
- [x] No hardcoded waits; auto-retrying assertions and `expect.poll`.
- [x] Each test is independent (fresh context per test).
- [ ] All tests pass. They don't: the 2 failures are real app findings, kept on purpose.

## Next steps

- Fix findings 1–3, then re-run `npm run e2e`.
- Decide on 6–8, then encode the decisions as scenarios.
- Optionally run `npm run e2e` in CI or as a pre-push hook, in line with "validate after every change".
