---
title: 'Fix: starter Master Data is seeded twice on first run'
type: 'bugfix'
created: '2026-11-02'
status: 'done'
baseline_commit: 'f5ec4e91f2f2b29dfd39e4ed272c348968f3a4e8'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/features/master-data.feature'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `MetadataService.ensureSeeded()` reads the Master Data table and then writes the starter groups in separate steps. When two calls overlap, both see an empty table and both seed, so every category and payment mode appears twice. React StrictMode runs the load effect twice in development, so this happens on every first run there. In production it happens when two tabs start at once.

**Approach:** Make check-and-seed one atomic step: `metadataRepository.seedIfEmpty(groups)` runs in a single Dexie read-write transaction on `metadataGroups`, and `ensureSeeded()` uses it. IndexedDB runs overlapping read-write transactions on the same store one after another, across tabs too, so the second caller sees the first caller's data and does nothing. To prove it: a unit test runs two seeds at once and expects exactly one set. The existing "starter categories and payment modes on first run" scenario also runs against the dev server, where StrictMode reproduces the race on every run. There is no migration for existing duplicates; per the clean-database policy, the user clears site data.

</frozen-after-approval>

## Implementation Notes

- Implemented and reviewed inline (no subagents), as in the previous build. The user's other ask, making category add/remove easier to find, was split off into `deferred-work.md` as the next build.
- `MetadataRepository.seedIfEmpty(groups)`: Dexie `transaction('rw', metadataGroups)` with a `count()` check, then `bulkAdd`. `ensureSeeded()` is now one call to it.
- Unit test `MetadataService.test.ts` › "seeds once when two first-run loads overlap": a mutation check confirmed it fails against the old check-then-write code.
- E2E: a two-tab scenario can't reproduce the race through the UI, because seeding runs at passphrase set-up and two tabs never reach that at the same moment. Instead, `playwright.config.ts` gained a `dev-server` project that re-runs `@dev-server` scenarios on Vite's dev server, where StrictMode double-runs the load effect. "Starter categories and payment modes on first run" is tagged `@dev-server`. A mutation check confirmed it fails with the old code (24 extra groups) and passes with the fix on both projects.
- Surprise: the dev server reloads the page once after first-visit dependency optimisation, which raced the e2e `unlock()` helper (it saw the set-up screen, then acted on the unlock branch). `unlock()` now retries the whole decision with `toPass`.
- Docs: `@dev-server` added to `features/README.md`; architecture §2.2 seeding line notes the atomic step.
- Verification: `vitest` 127/127, `tsc` (app and e2e) and `eslint` clean; `npm run e2e` 211/213, the 2 failures being the known tab-bar and instrument-copy findings.

## Review Triage Log

Inline pass. Blind floor: diff ≈ 7 kB → floor(sqrt(7) + 1) = 3.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | `seedIfEmpty` returned a boolean nothing reads | low | `ensureSeeded` ignored it; surface added for no caller | patch: returns `void` |
| 2 | The dev-server webServer also starts when only the `production` project runs | low | A few seconds of start-up; Playwright starts every webServer | reject (negligible) |
| 3 | `unlock()` retries could hide a real reload flicker | low | Production has no dependency-optimisation reload; `auth.feature` drives the unlock screen step by step without this helper | reject |
| 4 | A `bulkAdd` id collision would abort the seed | false | Seed ids are fresh nanoids per build; not reachable | reject |
| 5 | Deleting every category would trigger a re-seed | false | Payment modes are fixed and can't be deleted, so the table is never empty after the first run | reject |
