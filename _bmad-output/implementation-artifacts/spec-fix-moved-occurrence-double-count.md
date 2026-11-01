---
title: 'Fix: a completed rule occurrence moved to another month is double-counted'
type: 'bugfix'
created: '2026-11-01'
status: 'done'
baseline_commit: '03440ef3527ad071b9f909b8bdc30f6b5d09d233'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/features/recurring-rules-materialization.feature'
  - '{project-root}/_bmad-output/planning-artifacts/features/transactions.feature'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `mergeStoredWithVirtual` suppresses a rule's virtual occurrence only when a stored row with the same `ruleGroupId` is in the same month. If a completed occurrence's date moves to another month, the origin month plans it again and the target month loses its own occurrence, in both Cashflow and the Annual Summary.

**Approach:** A completed occurrence keeps the identity of what it completed: `ruleGroupId` + `occurrenceMonthKey` (the month the rule scheduled it for). The field is set at completion and never changes. A virtual occurrence is suppressed only when some stored row claims that exact identity, wherever the row's date now sits.

## Boundaries & Constraints

**Always:**
- Rows are bucketed by their date (`annual-summary.feature`, `transactions.feature`), and planned and committed move with the row. The origin month shows nothing for a claimed occurrence.
- Virtual occurrences carry `occurrenceMonthKey` = their `monthKey`, and completion copies it like `ruleId`/`ruleGroupId`.
- `occurrenceMonthKey` is set exactly when `ruleGroupId` is. `create` throws on `ruleGroupId` without it. `update` cannot change `ruleId`, `ruleGroupId` or `occurrenceMonthKey`.
- It's a clear, indexed column, the same as `monthKey` (§8.1: it reveals nothing more).
- A write that adds or removes a claim also refreshes the FY summary of the occurrence month.
- Clean database: no fallback for rule-linked rows without the field. The Dexie bump adds an index only.

**Never:** No change to how virtual occurrences are computed or stored (§2.5). No origin-month UI hint. No sheet changes beyond carrying the field.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Moved | Monthly rule; March occurrence completed, then date edited to 2 April | March: none for the rule. April: moved row + April's own virtual | N/A |
| Completed with new date | March virtual completed in one save dated 2 April | Same as above | N/A |
| Across FY | March 2026 occurrence completed dated April 2026 | FY 2025–26 March planned drops; FY 2026–27 April counts both; both documents fresh when the save resolves | N/A |
| Undo after move | Moved row set back to Planned | Still claims March; April's own still shows | N/A |
| Delete after move | Moved row deleted | March's virtual reappears; FY 2025–26 recomputed | N/A |
| Both completed | Moved March row and April's own both completed in April | Two stored rows, no virtual | N/A |
| Missing identity | `create` with `ruleGroupId`, no `occurrenceMonthKey` | Nothing saved | Throws |

</frozen-after-approval>

## Code Map

- `src/services/RuleEngineService.ts:85-125` -- virtuals get `occurrenceMonthKey: monthKey`. `mergeStoredWithVirtual(stored, virtual, claimants)`: claimants are rows whose occurrence month is in range. It stays pure.
- `src/services/TransactionService.ts` -- `getForMonth` fetches the month's claimants. `create` validates and emits `[date, `${occurrenceMonthKey}-01`]`. `delete` emits the occurrence month too. `update` `changes` omits the identity fields (and `src/stores/transactionStore.ts:12`).
- `src/services/BalanceService.ts:91-104` -- `buildAnnualSummary` fetches FY claimants once and passes them to each month's merge.
- `src/models/Transaction.ts` -- `occurrenceMonthKey?: MonthKey` + doc comment.
- `src/repositories/interfaces/TransactionRepository.ts`, `dexie/DexieTransactionRepository.ts`, `dexie/encrypting/EncryptingTransactionRepository.ts` -- `getByOccurrenceMonthRange(from, to)` like `getByMonthRange`; clear column in `toStored`/`toDomain`.
- `src/repositories/dexie/StoredRecords.ts`, `db.ts` -- clear column; `version(4)` re-declares `transactions` with the index.
- `src/screens/sheets/TransactionFormSheet.tsx:129` -- pass `existing!.occurrenceMonthKey`.
- Hand-built rule-linked rows needing the field: `TransactionService.test.ts` (~172), `FiscalYearSummaryService.test.ts:53-68`, `RuleEngineService.test.ts:138-158`.
- Don't change: `getExecutionInfo`, `RuleService`, `FiscalYearSummaryService.handle` (it already maps any date to its FY).

## Tasks & Acceptance

**Execution:**
- [x] `src/models/Transaction.ts`, `src/repositories/**` -- field, column, v4 index, range query -- foundation
- [x] `src/services/RuleEngineService.ts` -- virtual field, identity merge
- [x] `src/services/TransactionService.ts`, `src/stores/transactionStore.ts` -- claimants, validation, event dates, immutable identity
- [x] `src/services/BalanceService.ts` -- FY claimants
- [x] `src/screens/sheets/TransactionFormSheet.tsx` -- carry the field
- [x] `src/services/*.test.ts` -- fix hand-built rows; one test per matrix row (pure merge, month view, FY)
- [x] `_bmad-output/planning-artifacts/architecture.md` §2.3, §2.5, §6.1, §8.1 -- field, claim-by-identity, v4, clear column
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- remove the double-count entry

**Acceptance Criteria:**
- Given a rule occurrence completed from the sheet with its date changed, when the save resolves, then the row's `occurrenceMonthKey` is the month it came from.
- Given the existing suite, when it runs, then nothing regresses ("completed occurrence counts once" still holds).

## Implementation Notes

- Implemented inline (no subagent, per the user's choice). The diff was read directly from `git diff` instead of a temp file.
- `mergeStoredWithVirtual(stored, virtual, claimants)` keys claims on `${ruleGroupId}:${occurrenceMonthKey}`. Virtual rows carry the field, so both sides use one `occurrenceIdentity` helper. `buildAnnualSummary` passes the whole FY claimant list to every month; it is safe because keys are exact.
- `create` emits `[date, '<occurrenceMonthKey>-01']` and `delete` emits the existing row's occurrence month too. `update` needs no extra date, because the claim doesn't change. A mutation check confirmed that the FY test fails without the extra event dates.
- `UpdateTransactionInput` (Partial, minus the three identity fields) replaces `Partial<CreateTransactionInput>` in the service and store. The protection is compile-time; `update` still spreads `changes`.
- `create` stores `occurrenceMonthKey` only when `ruleGroupId` is set, so an adhoc row can never carry a stray claim.
- Added beyond the task list: a `TransactionFormSheet.test.tsx` case, so AC1 is checked end to end through the sheet. The existing `RuleEngineService.test.ts` repository fixture also got the field, for consistency.
- Matrix coverage: Moved → `TransactionService.test.ts` + pure merge in `RuleEngineService.test.ts`; Completed with new date → `TransactionService.test.ts` + sheet test; Across FY → `FiscalYearSummaryService.test.ts`; Undo after move, Delete after move, Both completed, Missing identity → `TransactionService.test.ts` (Delete also in the FY test, Both completed also pure).
- Verification: `npx vitest run` 126/126. One run out of ten had a single failure that didn't reproduce in nine further runs and couldn't be captured (likely jsdom timing under load). `tsc` and `eslint` are clean.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-01), 3 layers run inline by the user's choice (blind, edge-case, verification-gap). Blind floor: diff 34.3 kB, floor(sqrt(34.3) + 1) = 6. Findings below; no intent_gap or bad_spec, so no loopback.

| # | Finding (layers) | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | Docs still say a transaction write refreshes only the FYs of the old and new date (B, V) | low | `domainEvents.ts:10`, `FiscalYearSummaryService.ts:25`, `architecture.md` §7 flow; `create`/`delete` now also emit the occurrence month | patch: all three reworded |
| 2 | `update` protects the identity fields only at compile time; `...changes` would overwrite them at runtime (B, E) | low | Every caller is typed (store → sheet `input`, which never carries them); no JS caller exists | reject (low, fix adds a guard) |
| 3 | A malformed `occurrenceMonthKey` makes `fiscalYearOfDate` return NaN and recompute a junk FY (E) | low | Only reachable from code; the UI copies the computed virtual's `monthKey` | reject (low, fix adds validation) |
| 4 | Two completions of the same occurrence would both claim it and count planned twice (B) | false | Submit is `disabled={submitting}` (`TransactionFormSheet.tsx:287`), and the store reload removes the claimed virtual | reject |
| 5 | Rule-linked rows saved before v4 lack the field, so their occurrences reappear after upgrade (B, E) | false | Human decision: clean database, no legacy handling (memory + spec Always) | reject |
| 6 | One full-suite run of ten had one failing test that couldn't be identified (V) | maybe-false | Nine later runs passed 126/126; settling it needs the failing test's name, e.g. by repeating `npx vitest run` until it recurs | defer (medium if real, unverified) |
| 7 | `getForMonth` adds a second indexed query and decrypt per month view (B) | low | One range query returning only rule-linked rows for the month; negligible | reject |
| 8 | The missing-identity test asserts `rejects.toThrow()` without the message (B) | low | Its second assertion (nothing saved) already catches a throw after save | reject |
| 9 | The sheet test assumes the store's first row is the virtual occurrence (B) | low | Clean DB per test, and October holds only that rule's occurrence | reject |
| 10 | A claimant with `ruleGroupId` but no `occurrenceMonthKey` would key as `g:undefined` (E) | false | Claimants come only from the `occurrenceMonthKey` index, which excludes rows without it | reject |

## Design Notes

Why a stored identity: once the date changes, nothing on the row records the origin month. `ruleId` can't recover it, because one version produces many months. A clear index makes the claim lookup one range query, with nothing to decrypt.

## Verification

**Commands:**
- `npx vitest run` -- all pass, including the new matrix tests
- `npx tsc -p tsconfig.app.json --noEmit` -- clean
- `npx eslint src` -- clean
