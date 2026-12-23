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
  summary: Build F1b — Google sign-in against fino-planner-dev (Firebase SDK wired from `.env`), the cloud key profile at /users/{uid} (KDF parameters, salt, verification hash) and second-device set-up from the same passphrase; nothing else uploaded (architecture §10).
  evidence: Split from Build F1 on 2026-11-13 at the user's choice; F1a (security hardening and the January-rules re-import) is built first because the uploaded profile must already carry the 600,000-iteration parameters.
- source_spec: `_bmad-output/implementation-artifacts/spec-build-f1b-google-sign-in.md`
  summary: Build F1d — more sign-in options (Microsoft and/or email link) with a settings screen to link several sign-in methods to one account, and the matching content-security-policy entries.
  evidence: Raised 2026-11-21 while reviewing F1b. F1b stays Google-only but provider-neutral; different providers give different Firebase uids unless linked (same verified email auto-links if the console's "link accounts that use the same email" setting is on, to be confirmed). Planned after F1c; the user hasn't chosen which providers.
- source_spec: `_bmad-output/implementation-artifacts/spec-build-f1b-google-sign-in.md`
  summary: The content security policy may block part of Google's real sign-in popup (extra origins loaded by apis.google.com or extra frames); unverified, medium if true.
  evidence: Playwright runs against a stand-in, so only a real sign-in on `npm run build && npm run preview` (policy applied) shows any violation in the browser console. Settle it with that check on a Mac and an iPhone; add the origins it names to `vite.config.ts`.
- source_spec: `_bmad-output/implementation-artifacts/spec-build-f1c-f2-cloud-backup.md`
  summary: Build F3 — pull and merge: download everything on a new or reset device after sign-in and passphrase, live updates, latest-change-wins, rule groups, summary rebuild, "Updated from another device".
  evidence: F2 only pushes (a backup). Release F2 and F3 together so a second device can read what the first uploaded. Also needed before the planned per-FY local cache (architecture §6.3): export reads only what is on the phone.
- source_spec: `_bmad-output/implementation-artifacts/spec-build-f1c-f2-cloud-backup.md`
  summary: Build F4 — harden the cloud rules and test them against the Firebase emulator; add a two-device e2e scenario.
  evidence: The F2 rules were written by hand and checked only through the stand-in cloud; a mistake in them shows up only against the real service.
