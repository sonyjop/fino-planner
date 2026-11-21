---
title: 'Duplicate-instrument message reads "An instrument"'
type: 'bugfix'
created: '2026-11-21'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Adding an instrument whose name already exists in a payment mode shows "A instrument with this name already exists in …". The article is wrong, and the "Instrument nicknames must be unique within a payment mode" e2e scenario, which expects "An instrument", failed.

**Approach:** The message builder in `MetadataService` returns the noun with its own article ("A sub-category", "An instrument"). Wording only; no behaviour change.

</frozen-after-approval>

## Implementation Notes

- `src/services/MetadataService.ts`: `itemNoun` became `itemNounWithArticle`.
- `src/services/MetadataService.test.ts`: new test pins the "An instrument …" message (case-insensitive duplicate in Credit Card).
- Review skipped: a one-line wording fix with a pinning test.
- Verification: `tsc -b` and eslint clean; 252 unit tests pass; the master-data e2e feature, 45 of 45, including the nickname-uniqueness scenario. The full suite was last run before this change (256 of 257, this scenario the only failure) and wasn't repeated.
