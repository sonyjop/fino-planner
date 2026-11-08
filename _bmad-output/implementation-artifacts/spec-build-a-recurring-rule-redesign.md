---
title: 'Build A: recurring rules as groups of versions'
type: 'feature'
created: '2026-11-08'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'c9a4cc8bd891b885f7d6f2a88b6fcd6a0f922e98'
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Manual testing found rule versions chosen at random when they share a start date, a rule starting mid-month skipping its first month, back-dated changes producing backwards date ranges, and pause/cancel missing months of older versions. The cause: "current version" is computed four different ways, and status lives on each version.

**Approach:** Rebuild rules exactly as agreed in architecture.md §2.4–2.5 (G1–G4, V1–V9, M1–M3): a `RuleGroup` (fixed name/type/sub-category, stored status, derived Inactive, overall range, revision) plus `RuleVersion`s (latest/old/replaced, inclusive non-overlapping ranges). All rule logic lives in a pure `src/domain/rules.ts` that plans change sets, which the repository commits atomically. **Tests first**: domain and repository unit tests plus e2e step definitions for the updated features, then the implementation.

## Boundaries & Constraints

**Always:** follow §2.4–2.5, §5, §6.1 and §8.1 literally. Services and screens hold no rule logic; validation happens in the domain. Encrypt records before opening the IndexedDB transaction. Keep the occurrence identity (`ruleGroupId` + `occurrenceMonthKey`), `mergeStoredWithVirtual`, and the transaction fields `ruleId` (version id) and `ruleGroupId`. Use the on-screen wording from the feature files.

**Never:** skipped months or payment lines (Build B; `@build-b` stays skipped). No data migration: v5 drops `rules`, and the user clears site data. No new libraries. No changes to one-off transactions or Master Data.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected |
|---|---|---|
| Same-day correction | v1 ₹3,500 from 7 Nov, nothing recorded; save ₹3,400 keeping 7 Nov | v1 replaced; v2 latest from 7 Nov |
| Replace a scheduled change | v1 from 1 Nov, v2 from 1 Feb, Jan recorded; save ₹2,00,000 keeping 1 Feb | v2 replaced; v1 ends 31 Jan; v3 from 1 Feb |
| Start in a recorded month | Nov recorded; S = 1 Nov | refused; earliest 2026-12-01 |
| Move start later | v1 from 1 Sep, nothing recorded; only S = 1 Oct | v1 replaced; v2 from 1 Oct, same terms |
| No change | untouched save | `unchanged`; nothing written |
| First month | start 7 Nov, day 18 / day 1 | occurs 18 Nov / 1 Nov |
| Due day moved | day 5→25 / 25→5 from 10 Nov | one Nov occurrence: 25 Nov / 5 Nov |
| Change mid-month | new amount from 20 Nov, day 5 | Nov uses the new amount |
| Paused / stopped | multi-version rule | no month planned under any version |
| Extend an ended rule | ended 31 Oct; new end 31 Mar from 2 Nov | v1 keeps 31 Oct; v2 2 Nov–31 Mar; not Inactive |
| Concurrent saves | two saves from the same revision | second throws `RuleConflictError`; writes nothing |
| Invalid input | amount ≤ 0, day 0/32, end < start, quarterly/yearly without month, identity change | refused with reason |

</frozen-after-approval>

## Code Map

- `src/models/RecurringRule.ts` -- replace `RecurringRule`/`RuleStatus` with `RuleGroup`, `RuleVersion`, `RuleSnapshot`, `RuleChangeSet`, and plan outcome types.
- `src/domain/rules.ts` (new) -- the pure functions in the §2.4 table. Reuse `daysInMonth`, `pad2` and `todayDateString` from `src/utils/date.ts`.
- `src/repositories/interfaces/RuleRepository.ts`, `dexie/DexieRuleRepository.ts`, `dexie/encrypting/EncryptingRuleRepository.ts`, `dexie/StoredRecords.ts` -- the §5 interface. Encrypted/clear split per §8.1. `commit` runs one `db.transaction('rw', ruleGroups, ruleVersions)` that re-reads `revision`.
- `src/repositories/dexie/db.ts` -- `version(5)` per §6.1.
- `TransactionRepository` + Dexie/encrypting impls -- remove `getByRuleId`.
- `src/services/RuleService.ts` -- `list` (group + latest + status, read-only), `get(groupId)` (snapshot; recorded months from `transactionRepository.getByRuleGroupId`), `getVersion`, `create`, `revise` (returns the outcome), `pause`/`resume`/`stop`, `delete`. After each commit: `MetadataService.markUsed`, `domainEvents.emit({type:'rulesChanged'})`.
- `src/services/RuleEngineService.ts` -- `computeVirtualPlannedTransactions(groups, versions, y, m)` via `occurrenceFor`; `getExecutionInfo(groupId)`; `mergeStoredWithVirtual` unchanged.
- `src/services/OccurrenceService.ts` (new) -- `complete(occurrence, input)`: the rule path moved out of `TransactionService.create`, which becomes one-off only.
- `src/services/BalanceService.ts` -- `buildAnnualSummary` loads groups and versions; remove `getMonthSummary`.
- `src/stores/ruleStore.ts`, `src/stores/transactionStore.ts` -- rule summaries; pause/resume/stop; `revise` returns the outcome; `complete`.
- `src/screens/Rules/{RulesScreen,RuleStatusFilterChips,RuleRow}.tsx` -- statuses Active/Paused/Stopped/Inactive.
- `src/screens/sheets/RuleFormSheet.tsx` -- disabled identity fields; Start Date pre-filled with the latest start; earliest-date, refusal and "No changes to save" messages; Stop rule; read-only when stopped; Delete only with nothing recorded; history labels.
- `src/screens/sheets/TransactionFormSheet.tsx` -- completes via the store's `complete`; origin link from `getVersion` + the group name.
- `src/utils/rule.ts` -- `describeSchedule(version)`.
- `src/test/dbTestUtils.ts` -- clear the new tables.
- e2e: `e2e/steps/data.steps.ts` (`I have stopped`; amount changes fill "Start Date"; drop rename), `e2e/steps/rules.steps.ts` (drop the old/new rule-row step).

## Tasks & Acceptance

**Execution:**
- [x] `src/domain/rules.test.ts`, `src/repositories/dexie/encrypting/EncryptingRuleRepository.test.ts`, rewritten `RuleService.test.ts` and `RuleEngineService.test.ts`, e2e step edits -- write first, from the I/O matrix and features; confirm they fail.
- [x] `src/models/RecurringRule.ts`, `src/domain/rules.ts` -- model and domain until the domain tests pass.
- [x] `db.ts`, `StoredRecords.ts`, rule repositories, `dbTestUtils.ts` -- schema v5 and atomic commit until the repository tests pass.
- [x] `RuleService`, `RuleEngineService`, `OccurrenceService`, `TransactionService`, `BalanceService` -- rewire; adapt `FiscalYearSummaryService.test.ts`, `TransactionService.test.ts`, `MetadataService.test.ts` (drop chain-break) and `TransactionFormSheet.test.tsx`.
- [x] stores and screens -- UI per the features.
- [x] Remove the dead functions; update architecture §7 wording if needed.

**Acceptance Criteria:**
- Given the updated features, when `npm run e2e` runs, then every non-`@build-b` scenario passes except the two known failures (tab bar, "A instrument" message).
- Given any save that fails or races, then nothing partial is written.
- Given the code, then only `src/domain/rules.ts` decides which version applies, and `save`/`updateStatus`/`delete`/`getActiveVersionAt`, `getByRuleId` and `getMonthSummary` are gone.

## Implementation Notes

- Implemented inline (the user chose inline execution earlier in the session), tests first: `src/domain/rules.test.ts` (48 tests, one or more per matrix row), `EncryptingRuleRepository.test.ts` (commit, encryption split, version order, conflict guard, delete), rewritten `RuleService.test.ts` and `RuleEngineService.test.ts`, and the e2e step changes were written and seen failing before any implementation.
- `src/domain/rules.ts` holds every rule. Two choices the spec left open, decided here: (1) when a start-date move or replacement leaves an older version running, it runs up to the new start only if it previously ran up to the replaced version; an earlier end of its own is kept. (2) `planContext(isKnownItem)` lets the service check sub-categories and instruments against Master Data, archived entries included (V8).
- `RuleService.create` now returns the `RuleGroup`; `RuleService.getGroup` was added for the transaction sheet's "From recurring rule" link (name from the group, number from the version). Because a rule with recorded months can't be deleted, that link always resolves now.
- `OccurrenceService.complete` also refuses to record the same rule month twice.
- Tests that create rules now seed Master Data (`seedMasterData` in `src/test/dbTestUtils.ts`), because rules validate that their ids exist. The chain-break test in `MetadataService.test.ts` became "stamps use when a rule is revised onto a new instrument".
- UI: `ToggleGroup` and `GroupedSelectField` gained `disabled`; the rule sheet wraps its fields in a `fieldset` disabled for stopped rules. The e2e "I see a … button" step now waits, since Delete rule appears once the sheet has loaded the rule's recorded months.
- `RuleService` stamps Master Data as used before committing, so a refused or failed commit never leaves a saved rule pointing at a deletable entry.
- Feature correction: the outline example `"Duration" to "Has an end date"` saved today's default end date (2 Nov) with a 1 Dec start — invalid under V8 — so it became the scenario "Adding an end date saves a new version" with a real end date.

## Spec Change Log

## Review Triage Log

Inline pass (the user chose inline execution earlier in the session). Diff ≈ 182 kB → floor(sqrt(182) + 1) = 10.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | Changing only the start date to a later day replaced the latest version even when it had recorded months, so its other planned months vanished | high | `planRevision`'s `replaces` marks the latest version replaced for a date-only move; with October recorded and a move to 1 Dec, v1 became "replaced" and Sep/Nov lost their occurrences — breaks V4's "a replaced version never has recorded months" and the user's "unless there are existing rule instances" | patch: refuse when a replaced version has recorded months; domain test added; architecture V5 wording |
| 2 | "A rule with recorded months can't be deleted" checked that Delete is absent before the sheet had loaded the recorded months | medium | The "do not see a button" step passes immediately; Delete appears only once `RuleService.get` resolves, so the check could pass vacuously | patch: assert the message first, then the absent button |
| 3 | Opening a rule from "From recurring rule" before the Rules tab was ever visited shows "Add recurring rule" | medium | `RuleFormSheet` finds the rule in `useRuleStore.rules`, which only `RulesScreen` loads; the old code looked it up the same way, so this predates the change | defer |
| 4 | `getExecutionInfo` reads the group, versions and the rule's transactions (twice) for every rule row | low | Four reads per row per Rules visit; negligible at personal scale, and folding them together adds plumbing | reject |
| 5 | `RuleService.list` throws when a group has no versions | false | Groups and versions are only written together by one `commit` transaction; a version-less group can't be stored | reject |
| 6 | `OccurrenceService.complete` checks for a duplicate and then saves outside one transaction | low | Two simultaneous completes of one month are unlikely (the button is disabled while saving); the old code had no check at all | reject |
| 7 | An amount change with the pre-filled start date is refused for a rule with recorded months | false | That is V5 as agreed; the earliest-date hint is shown on the form and the refusal names the date | reject |
| 8 | The transaction sheet still recognises a computed month by its `virtual:` id | false | Unchanged behaviour the spec did not ask to change; completion now goes through the store's `complete` | reject |
| 9 | Stamping Master Data before the commit can leave an entry marked used when the save is refused | low | Deliberate fail-safe (the entry is archived instead of deleted later); recorded in Implementation Notes | reject |
| 10 | The read-only version view renamed "Effective"/"Status at the time" to "Applied"/"Version" without a scenario | low | Cosmetic labels; no feature asserts them | reject |
| 11 | Users with existing data keep transactions pointing at dropped rule groups | false | Accepted by the Boundaries (no migration; site data is cleared) | reject |
| 12 | No test shows the rule sheet surfacing a `RuleConflictError` | low | Two-tab conflicts are rare; the repository test proves the refusal, and the sheet shows `error.message` like other refusals | reject |
| 13 | `planRevision` revise path's unknown-instrument check (V8) is only tested via `planCreate` | low | Same `termsProblem` code path serves both; unlikely to diverge | reject |

## Verification

**Commands:**
- `npx vitest run` -- all pass
- `npm run typecheck && npx tsc -p e2e/tsconfig.json --noEmit` -- clean
- `npm run lint` -- clean
- `npm run e2e` -- only the two known failures
