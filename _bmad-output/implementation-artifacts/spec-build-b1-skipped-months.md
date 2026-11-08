---
title: 'Build B1: skipped months'
type: 'feature'
created: '2026-11-08'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'a78a150ba4c0ae3508da1783898982fbc674e8e5'
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A rule month that fell due and was never paid stays "planned" forever, and pausing or stopping a rule silently hides it — there is no record of what happened (architecture.md §2.4 G3, §2.5 M4).

**Approach:** Add a stored `skipped` transaction status, linked to the rule version that applied that month, listed under Completed at ₹0 and counted as planned with ₹0 committed. The domain (`src/domain/rules.ts`) plans skips; they are written in the same all-or-nothing rule commit, which now also carries transactions and bumps the group revision. Tests first; the skipped-month `@build-b` scenarios lose their tag.

**Decisions:** A *missed month* is a month of the rule — computed as if the rule were active — whose due date is before today and that has no entry. Completing a month skips every earlier missed month of that rule, from the rule's start (so gaps left by paying ahead are included). "Skip this month" skips only that month, past or future. "Undo skip" deletes the skipped entry. Pause, stop and resume each skip every missed month first. A skipped entry has the version's amount as planned, no actual, the due date as date, the version as `ruleId`, and no instrument. Completing or skipping a month that already has an entry is refused. Skipped months count as recorded (they block delete and set the earliest start).

## Boundaries & Constraints

**Always:** rule logic stays in the domain; services only load, plan and commit. Encrypt transaction records before the IndexedDB transaction opens. Keep occurrence identity (`ruleGroupId` + `occurrenceMonthKey`). The Status toggle still offers only Planned and Completed.

**Never:** payment lines (Build B2; its `@build-b` scenarios stay tagged and skipped); data migration; new libraries.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected |
|---|---|---|
| Complete with earlier unpaid months | Rent day 5 from 1 Sep, today 2 Nov; complete Nov | Sep and Oct skipped under v1; Nov completed |
| Paying ahead | complete Dec on 2 Nov | Sep, Oct skipped; Nov stays planned |
| Gap left by paying ahead | Jan completed on 2 Nov; on 10 Dec complete Dec | Nov skipped |
| Due today | due date = today | not skipped |
| Version link | Sep skipped, then a version from 1 Dec | the Sep entry keeps v1's id and amount |
| Skip by hand | skip Dec on 2 Nov | only Dec skipped |
| Undo skip | delete the skipped Nov | Nov planned again |
| Already recorded | complete or skip a month with an entry | refused; nothing written |
| Pause | pause on 2 Nov | Sep, Oct skipped; nothing planned from Nov |
| Resume | paused 2 Nov, resumed 10 Dec | Nov, Dec skipped; Jan planned |
| Stop | stop on 2 Nov | Sep, Oct skipped; nothing planned after |
| Totals | one skipped ₹24,000 month | Cashflow committed ₹0, planned ₹24,000, projected ₹0; Summary planned 24,000, done 0 |
| Counts as recorded | rule with a skipped month | delete refused; earliest start after it |
| Concurrent | two completes planned from one revision | second throws `RuleConflictError`; nothing written |

</frozen-after-approval>

## Code Map

- `src/models/Transaction.ts` -- `TransactionStatusKind` gains `'skipped'`.
- `src/models/RecurringRule.ts` -- `RuleChangeSet.transactions?: Transaction[]`.
- `src/domain/rules.ts` -- `PlanContext.today`; `missedMonths(snapshot, beforeMonth?)` (occurrences computed with `{ ...group, status: 'active' }`); `planComplete(snapshot, occurrence, input, ctx)` and `planSkip(snapshot, occurrence, ctx)` return change sets that bump the revision and carry the entries; `planPause`/`planStop`/`planResume` add skipped entries.
- `src/repositories/dexie/DexieRuleRepository.ts` -- `commit` also writes `db.transactions` in the same `rw` transaction (`StoredRuleChangeSet.transactions`).
- `src/repositories/dexie/encrypting/EncryptingTransactionRepository.ts` -- expose `encode(tx)` (today's private `toStored`); `EncryptingRuleRepository` receives it via its constructor; wire in `src/repositories/index.ts`.
- `src/services/OccurrenceService.ts` -- `complete` and new `skip` load `RuleService.get`, plan, `markUsed`, commit, emit `transactionsChanged` with every written date.
- `src/services/BalanceService.ts` -- `effectiveAmount` and committed amount are 0 for `skipped`.
- `src/stores/transactionStore.ts` -- `skip(occurrence)`.
- `src/screens/Cashflow/CashflowScreen.tsx` -- Completed lists `actual` and `skipped`.
- `src/screens/Cashflow/TransactionRow.tsx` -- a skipped row shows "Skipped" where the instrument goes.
- `src/screens/sheets/TransactionFormSheet.tsx` -- "Skip this month" on a computed occurrence; a skipped entry shows its origin link and only "Undo skip".
- e2e: `e2e/steps/data.steps.ts` (`I have skipped the <Month Year> occurrence of "<rule>"`), `e2e/support/app.ts` (helper).
- Features: drop `@build-b` from the skipped-month scenarios in `recurring-rules-materialization.feature`, `cashflow-dashboard.feature`, `annual-summary.feature`; `features/README.md` tag note; architecture §2.5 M4 wording ("every earlier missed month, from the rule's start") and §9 item 7.

## Tasks & Acceptance

**Execution:**
- [x] `src/domain/rules.test.ts`, `src/services/OccurrenceService.test.ts` (new), `RuleService.test.ts`, `BalanceService.test.ts`, `EncryptingRuleRepository.test.ts`, e2e step -- write the matrix rows as tests first; confirm they fail.
- [x] models + `src/domain/rules.ts` -- skip planning until domain tests pass.
- [x] repositories -- transactions in the atomic commit.
- [x] `OccurrenceService`, `RuleService`, `BalanceService`, stores -- rewire.
- [x] Cashflow screen, row, transaction sheet -- UI per the scenarios.
- [x] features, README, architecture -- untag, reword.

**Acceptance Criteria:**
- Given the features, when `npm run e2e` runs, then every non-`@build-b` scenario passes except the two known failures, and the 11 untagged skipped-month scenarios run.
- Given any complete, skip, pause, stop or resume, then its entries and status change are written together or not at all.

## Implementation Notes

- Implemented and reviewed inline, as in Build A. Tests first: 12 domain tests for skipping, `OccurrenceService.test.ts` (9), a repository test for transactions inside a refused commit, a `BalanceService` test for skipped amounts, and the `I have skipped …` e2e step — all seen failing before the implementation.
- `planComplete` and `planSkip` take the month key and recompute the occurrence from the current versions, rather than trusting the computed transaction the sheet holds. Completing or skipping bumps the group revision, so it is guarded like any other rule save, and rule rows refresh their "Last/Next".
- `EncryptingTransactionRepository.encode` (was the private `toStored`) is injected into `EncryptingRuleRepository`, so a rule's months are encrypted exactly like other transactions before the commit transaction opens; `DexieRuleRepository.commit` now spans `ruleGroups`, `ruleVersions` and `transactions`.
- `RuleService.get` sorts `recordedMonths`. Two existing tests changed expectation because completing a month now also records the earlier unpaid ones (`RuleService.test.ts` recorded months; `TransactionFormSheet.test.tsx` counts only the completed entry).
- A skipped month's sheet shows only its rule link, a note and "Undo skip" (a delete).
- Feature correction found by the full e2e run: "Stopping a rule makes it read-only" expected Delete rule after stopping, but stopping now records the unpaid September and October as skipped, which (correctly, G4) blocks deletion. Its rule now starts after today, so it still proves a stopped rule with nothing recorded can be deleted; "Stopping keeps past unpaid months as skipped" covers the skips.
- Consequence worth knowing: a rule created with a start date years back, with nothing recorded, skips every past month the first time a month is completed, paused or stopped — the agreed "from the rule's start".

## Spec Change Log

## Review Triage Log

Inline pass. Diff ≈ 58 kB → floor(sqrt(58) + 1) = 8.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | "Undo skip" deletes the entry without bumping the group revision | low | A save planned before the undo still sees the month as recorded, which only makes its earliest start more conservative; nothing wrong is written | reject |
| 2 | Completing a month whose rule changed after the month list loaded records the new terms, not the ones the sheet showed | low | `planComplete` recomputes from current versions by design; the newer terms are the true plan and the list reloads after the save | reject |
| 3 | `TransactionService.update` could turn a skipped entry into a completed one | false | No screen offers it: a skipped entry's sheet has only "Undo skip"; the update path is unreachable for skipped rows | reject |
| 4 | A rule started years back skips every past month on its first completion | false | Agreed semantics ("from the rule's start", approved in the spec); recorded in Implementation Notes for the user | reject |
| 5 | Deleting a completed month leaves the skips it created | false | Skips are independent records of months that were never paid; deleting a later payment doesn't make those months paid. Each can be undone on its own | reject |
| 6 | Pausing a long-unused rule writes many skipped rows in one commit | low | One IndexedDB transaction with a few hundred encrypted rows at most for a personal app | reject |
| 7 | The earliest-start message says a skipped month is "already recorded" | false | Skipped months are recorded by definition (R5/V4); the wording holds | reject |
| 8 | No component test covers "Skip this month" / "Undo skip" in the sheet | low | The e2e scenarios "Skipping a month by hand" and "Undoing a skip plans the month again" drive both buttons in the real app and assert the outcome | reject |

## Verification

**Commands:**
- `npx vitest run` -- all pass
- `npm run typecheck && npx tsc -p e2e/tsconfig.json --noEmit` -- clean
- `npm run lint` -- clean
- `npm run e2e` -- only the two known failures
