---
title: 'Compact Cashflow screen, list search and paise'
type: 'feature'
created: '2026-12-23'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Cashflow screen spends its height on a title, a tagline and a tall net card, so Upcoming and Completed get little room (on a short window, none). Amounts can't have paise. There is no way to find a row.

**Approach (asked for 2026-12-23):** Drop the title and tagline. Put Income, Expenses and Net this month side by side under the month selector. The selector and cards take about 20% of the height, kept at the top; Upcoming and Completed split the rest equally. Each list gets its own search box. Amounts accept two decimals.

</frozen-after-approval>

## Implementation Notes

- The "Cashflow" `h1` stays but is visually hidden (screen readers and the 50+ scenarios that name the screen by it); the tagline is gone.
- Net this month lost its "after all planned transactions" subtext; it is the third card on the row.
- Both lists always take equal shares, even when one is empty (as asked). Each keeps 7 rem as a minimum, and the screen scrolls on a window too short for that (fix d41f666).
- Search sits on the heading row of each list (no extra height), is a native `type="search"` at 16 px (no iOS zoom), narrows that list only and matches title, notes, category, sub-category and how it was paid; every word must match. "No matches." when nothing does. The cards always total the whole month.
- Paise: inputs `step="0.01"`; `formatCurrency` shows paise only when there are some (₹1,500 / ₹1,500.50); `roundMoney` keeps month, category and payment totals to the paisa so 100.10 + 200.20 is 300.30.
- Verification: tsc, eslint, vitest (two failures come from the uncommitted "Savings" seed edit, not this change); full e2e.

## Follow-up: tabs and date order (2026-12-23)

Asked for after seeing the equal split: Upcoming and Completed become two tabs, with a date sort.

- One list takes the whole height under the 20% header (about twice the rows of the equal split); the tab labels carry the row counts of the whole month, ignoring the search.
- One search box and one date-order button serve the open tab; each tab keeps its own query and order (Upcoming "Oldest first", Completed "Newest first" until flipped). The button names the current order and flips it.
- The open tab lives in `uiStore` (`cashflowList`), so it survives a month change and a visit to another screen; search and order reset when Cashflow is left.
- Gherkin: the two-lists-share-the-height scenario became "the open list takes the rest"; new tab, count and sort scenarios; "Nothing completed yet…" scenarios now open the Completed tab first. E2E helpers `showSection`/`cashflowTab` open the tab a step needs.
