---
title: 'Fix: filter chips scrollbar, default sub-category, sheets opening off-screen'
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

**Problem:** Manual testing (2026-11-09) found three bugs, all reproduced with Playwright at 390×844 and 1280×720. (1) The Rules screen's five status chips are 422 px wide in a 358/398 px row with `overflow-x: auto`, so a horizontal scrollbar appears and squeezes them. (2) The rule and transaction forms pre-select "Housing › House Rent", so an untouched picker files an entry as rent (v1-todo item 4). (3) On a long screen, "+" in Master Data opens the Add-instrument sheet below the visible window (sheet at 955–1284 px in an 844 px window), so it seems to vanish. `.shell` has `min-height: 100dvh` with no height cap and `contain: layout`, which makes it the containing block for the sheet's fixed backdrop; the shell grows with the page, so the sheet sits at the page's bottom. The same unbounded shell lets the tab bar scroll off long screens — the known failing scenario "The app fits a phone screen".

**Approach:** (1) Let the chips wrap; no horizontal scrolling. (2) Start Sub-category empty in both forms; the existing disabled-until-chosen Save/Add button enforces the choice. (3) Give `.shell` the window's height and let only `.content` scroll (`min-height: 0`), so sheets anchor to the visible window and the tab bar stays visible. Each fix gets an end-to-end scenario (a sheet opened from a long screen is visible; the chips don't scroll sideways; Sub-category starts empty). The "fill in a valid entry/rule but leave X empty" helper picks a sub-category, so it still tests the field it leaves empty.

</frozen-after-approval>

## Implementation Notes

- Implemented and reviewed inline. Checks first: a new scenario "A sheet opens on the visible screen, even from a long screen" (app-navigation), a chip-row check added to "Filter chips show how many rules have each status", and "Select sub-category" + disabled Add button checks in "The add-rule form" and "A new entry starts as a planned expense dated today". All failed before the fix, together with the long-known "The app fits a phone screen".
- `src/app/AppShell.module.css`: `.shell` is `height: 100vh; height: 100dvh` (fallback first) instead of `min-height`, the desktop `min-height: 100vh` is gone, and `.content` gets `min-height: 0` so it — not the page — scrolls. `contain: layout` stays, so fixed sheets and the add-transaction button still pin to the centred phone frame on a laptop; they now pin to the visible bottom on a long screen too.
- `RuleStatusFilterChips.module.css`: chips wrap; the overflow and the Safari repaint workaround that came with it are gone.
- Both forms start Sub-category empty; the existing disabled-until-chosen Add/Save button enforces the choice. The required-field helper picks a sub-category, and the transaction-sheet unit test now picks one (and checks Add entry is disabled until it does).
- Side effect, for the better: the add-transaction "+" on Cashflow stays above the tab bar on a long month instead of sitting below the fold.

## Review Triage Log

Inline pass. Changes ≈ 10 kB → floor(sqrt(10) + 1) = 4.

- false — Fixed-position children might now misplace: the backdrop and the Cashflow "+" are laid out against `.shell`, which is now exactly the window, so both sit on the visible screen (new sheet scenario; "Adding a transaction from the plus button" in the full run).
- false — Nested scroll areas on Cashflow and Rules: their lists keep their own fixed-height scroll ("Upcoming and Completed scroll on their own" passes); `.content` scrolls only what's outside them.
- low — On a phone the fifth chip wraps to a second line; it's the intended trade (all chips visible, no scrollbar) — reject.
- low — No scenario checks the Cashflow "+" stays visible on a long month; pre-existing gap the fix improves rather than causes — reject.
- false — `height` declared twice: the `100vh` line is the fallback for browsers without `dvh`, overridden where `dvh` is supported.
