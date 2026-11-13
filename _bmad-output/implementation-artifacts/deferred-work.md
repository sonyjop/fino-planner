- source_spec: `_bmad-output/implementation-artifacts/spec-master-data.md`
  summary: Transaction and rule forms pre-select the first sub-category (Housing › House Rent), so an untouched picker files the entry as rent.
  evidence: Both sheets seed `subCategoryId` from `pickableLeaves(...)[0].items[0]`; carried over from the old first-category default, riskier now with ~30 leaves. Starting empty with `required` would force a choice.
- source_spec: `_bmad-output/implementation-artifacts/spec-master-data.md`
  summary: No component tests pin the Cashflow summary cards (committed vs planned props) or the Annual Summary table columns.
  evidence: Verification-gap review: swapping `actual`/`planned` in `CashflowScreen` or the planned/committed cells in `CategoryBreakdownTable` passes the suite.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-moved-occurrence-double-count.md`
  summary: One full `npx vitest run` out of ten had a single failing test that couldn't be identified (unverified; medium if one of the suite's tests is flaky).
  evidence: Nine later full runs passed 126/126. To settle it, repeat `npx vitest run` until it recurs and capture the failing test's name (suspect jsdom sheet tests' default 1s `waitFor` under load).
- source_spec: none
  summary: Make adding and removing categories easier to find on the Master Data screen (rules unchanged: never-used deletes, used archives).
  evidence: User asked 2026-11-02 for "a way to add/delete categories"; both exist but are hidden behind the category sheet. Split from the seeding-race fix as a separate UI deliverable; it needs a placement decision.
- source_spec: `_bmad-output/implementation-artifacts/spec-build-a-recurring-rule-redesign.md`
  summary: Tapping "From recurring rule" on a completed month before the Rules tab has been opened shows the rule sheet as "Add recurring rule" instead of the rule.
  evidence: `RuleFormSheet` looks the rule up in `useRuleStore.rules`, which only `RulesScreen` loads on mount; the pre-redesign sheet had the same lookup. Loading rules at app start, or having the sheet load the group itself, would fix it.
- source_spec: none
  summary: Build B2 — pay one transaction with several instruments (payment lines whose total is the actual amount), as specified by the @build-b scenarios in transactions.feature, master-data.feature and recurring-rules-materialization.feature.
  evidence: Split from Build B on 2026-11-08 at the user's choice; skipped months (Build B1) is built first. Payment lines change the stored transaction shape, so this build needs one site-data clear.
- source_spec: none
  summary: Build F1b — Google sign-in against fino-planner-dev (Firebase SDK wired from `.env`), the cloud key profile at /users/{uid} (KDF parameters, salt, verification hash) and second-device set-up from the same passphrase; nothing else uploaded (architecture §10).
  evidence: Split from Build F1 on 2026-11-13 at the user's choice; F1a (security hardening and the January-rules re-import) is built first because the uploaded profile must already carry the 600,000-iteration parameters.
- source_spec: none
  summary: Build F1c — an outbox entry and deletion marker written in the same Dexie transaction as every repository write (transactions, rule groups with versions, metadata), for F2's push (architecture §5, §10).
  evidence: Split from Build F1 on 2026-11-13 at the user's choice; independent of F1a and F1b, invisible to the user, and adding tables needs no site-data clear. Planned after F1b.
- source_spec: `_bmad-output/implementation-artifacts/spec-build-f1a-security-hardening.md`
  summary: `vite build --mode prod` (the v1.0.0 build that loads `.env.prod`) gets base `/` instead of `/fino-planner/`, because `vite.config.ts` sets the GitHub Pages base only when `mode === 'production'`.
  evidence: Found while planning F1a; harmless until the release pipeline builds with `--mode prod`, which must also pick the base path (e.g. by command, with `e2e` the only exception).
- source_spec: `_bmad-output/implementation-artifacts/spec-meal-card-payment-mode.md`
  summary: The e2e `app.unlock()` helper can time out under a full parallel run because a passphrase set-up or unlock (600,000 PBKDF2 iterations since F1a) may take more than the 5-second `expectScreen('Cashflow')` wait inside its 25-second retry.
  evidence: The full run on 2026-11-13 (20 min) failed "Creating a yearly rule" with the Cashflow heading present in the snapshot just after the 25 s limit; the scenario passed alone in 6 s. It predates this change and comes from F1a's iteration count. A likely fix is a longer screen wait after submitting the passphrase in `e2e/support/app.ts`.
