---
title: 'Rename "Projected Balance" to "Net this month"'
type: 'chore'
created: '2026-11-21'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Cashflow card called "Projected Balance" is only this month's income minus expenses, not an account balance, so the name misleads (v1 to-do item 5).

**Approach:** Rename it "Net this month", as agreed with the user on 2026-11-21, everywhere it appears: the card label, the component, the summary field, the Gherkin and the e2e steps. Wording only; the figure and its subtitle ("after all planned transactions") are unchanged.

</frozen-after-approval>

## Implementation Notes

- `ProjectedBalanceCard` became `NetThisMonthCard` (tsx and css, moved with `git mv`); `BalanceService`'s `projectedBalance` became `netThisMonth`; the architecture file list and diagram follow.
- `cashflow-dashboard.feature` and `cashflow.steps.ts`: "the projected balance is" became "the net this month is".
- Review skipped: a mechanical rename; the type-check would catch any missed use.
- Verification: `tsc -b` and eslint clean; 252 unit tests pass; the cashflow-dashboard and annual-summary e2e features, 59 of 59. The full suite was not re-run.
