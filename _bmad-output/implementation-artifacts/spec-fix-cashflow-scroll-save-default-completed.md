---
title: 'Fix: Cashflow without an outer scroll, one Save button, new entries start Completed'
type: 'bugfix'
created: '2026-11-09'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/features/README.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Manual testing (2026-11-09) on Cashflow: (1) the screen scrolls as a whole on top of the Upcoming and Completed lists' own scrolls, because the header, the cards and two 320 px lists don't fit the window; (2) the transaction sheet's button reads "Mark completed" for a rule month (and "Add entry" / "Save changes" elsewhere); (3) a new one-off transaction opens as "Planned", while most entries are logged once paid.

**Approach:** (1) Cashflow fills the content area without scrolling: the title, month selector, projected balance and income/expense cards stay put; the Upcoming and Completed lists share the remaining height, each scrolling on its own; a section with nothing in it takes only its message's height; the lists end above the floating "+" button. (2) Decided with the user: the transaction sheet's button reads **Save** everywhere (new entry, edit, rule month). The Master Data sheets keep their own labels. (3) A new entry opens with Status **Completed**, so the sheet title becomes **"Add transaction"**; its payment line starts empty, and switching between Planned and Completed carries the typed amount and instrument over. Feature files, e2e helpers and unit tests that assumed the old default, labels or layout are updated; a scenario checks that the Cashflow screen itself doesn't scroll and that the "+" covers neither list.

</frozen-after-approval>

## Implementation Notes

- Implemented and reviewed inline. Checks first: "the Cashflow screen itself does not scroll" added to "Upcoming and Completed scroll on their own"; a new scenario "Both lists fit the screen, clear of the add button"; "A new entry starts as a completed expense dated today"; Planned chosen explicitly where a scenario adds a planned entry; "An instrument is optional" now expects the entry under Completed. All six affected scenarios failed before the fix.
- `CashflowScreen`: the screen is a full-height flex column; header items keep their height, and a section with rows (`sectionWithRows`) takes an equal share of what's left, while an empty one keeps its message's height. `ScrollableList` gained `fill` (no 320 px cap; takes its parent's height); the Rules screen keeps the cap. Bottom padding of the "+" height keeps both lists clear of it.
- `TransactionFormSheet`: new entries start Completed with one empty payment line; switching to Completed fills an untouched single line from what was typed while Planned. Title "Add transaction"; the submit button reads "Save" in every mode. Master Data's sheets keep their own "Save changes".
- e2e: `addTransaction` always chooses the row's status (Planned unless the table says Completed), and taps "Save"; the occurrence, completion and split helpers tap "Save". The new layout scenario first set up 18 entries and hit Playwright's 30 s limit, so it uses 8 planned + 3 completed — still enough to overflow both lists.

## Review Triage Log

Inline pass. Changes ≈ 30 kB → floor(sqrt(30) + 1) = 6.

- low — On a very short window (a phone in landscape) the header alone is taller than the area, so the content area scrolls again; everything stays reachable — reject (rare, and the fallback is safe).
- low — After switching a new entry Completed → Planned → editing the plan → Completed, the payment keeps its first typed amount instead of the edited plan; same rule the old actual-amount field followed — reject.
- low — The "+" clearance padding takes ~68 px from the lists; it's what keeps the last row readable (checked by "the add button covers neither list") — reject.
- false — `.screen > *` would also stop the fixed "+" from behaving: flex properties don't apply to a `position: fixed` child.
- false — The rule-month error "mark it Completed to save" no longer matches the button: the button now reads "Save", which the message's wording fits.
- false — The Rules screen loses its list cap: `fill` is opt-in; `RulesScreen` doesn't pass it.
