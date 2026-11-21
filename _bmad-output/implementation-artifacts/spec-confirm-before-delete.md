---
title: 'Ask before deleting a transaction or a rule'
type: 'feature'
created: '2026-11-21'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** One tap on "Delete" removed a transaction, and one tap on "Delete rule" removed a rule with all its versions (v1 to-do item 2).

**Approach:** Reuse the two-tap confirm Master Data already has. The first tap relabels the button "Delete permanently" and deletes nothing; the second tap deletes. Closing the sheet in between keeps the item. "Undo skip" stays one tap, since it only plans the month again.

</frozen-after-approval>

## Implementation Notes

- `TransactionFormSheet.tsx`: `handleDelete` asks first, `deleteExisting` deletes; "Undo skip" calls `deleteExisting` directly. `RuleFormSheet.tsx`: same two-tap on "Delete rule".
- The user chose no new dialog component, so the pattern matches Master Data. Known trade-off: a quick double-tap on the same spot deletes at once; a Cancel button or a moved confirm button would fix it if wanted.
- Gherkin: four scenarios gain the second tap; two new scenarios ("Deleting asks before it deletes" in transactions and in recurring-rules-lifecycle) check that the first tap deletes nothing and that closing keeps the item. The e2e helpers `I have deleted the transaction` and `useOnce` tap the second button too.
- Review skipped: small, and the full suite covers every delete path.
- Verification: `tsc -b` and eslint clean; 252 unit tests pass; full e2e 259 of 259, the first fully green run.
