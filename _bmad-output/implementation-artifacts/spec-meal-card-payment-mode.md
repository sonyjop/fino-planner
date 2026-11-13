---
title: 'Meal Card payment mode and a payment instruments fill-in sheet'
type: 'feature'
created: '2026-11-13'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The user pays some expenses with a Pluxee meal card, an employer-funded balance that can only be spent on food. None of the six fixed payment modes fits it, and lumping it under Wallet would mix restricted meal money with ordinary wallet money. The user also wants to decide their payment instruments in one place and have them prepopulated, rather than adding them one by one in Master Data.

**Approach:** Add a seventh fixed, system-defined payment mode, "Meal Card" (`mealCard`), shown after Wallet. Pluxee is the user's own instrument under it, not starter data. The user decided this on 2026-11-13 after seeing the trade-offs against "Pluxee under Wallet" and a mode literally named "Pluxee". A git-ignored Markdown fill-in sheet, `src/dev/payment-instruments.md`, lists the seven modes, the built-in Cash instrument and the instrument rules, with Pluxee pre-filled under Meal Card. A git-ignored dev import, run with one console paste, reads the sheet and adds its instruments, skipping any that already exist. No migration (clean-DB policy): the starter data brings Meal Card after a site-data clear.

</frozen-after-approval>

## Implementation Notes

- **Tests first.** `master-data.feature` now lists seven modes in its intro, the starter scenario and the fixed-modes scenario. A new scenario, "Paying with a meal card", adds Pluxee under Meal Card and a Lunch paid with it, then expects the row to read "Meal Card · Pluxee". It reuses existing steps only. The seed tests in `MetadataService.test.ts` expect seven modes; both failed before the change.
- **Mode.** `PaymentModeCode` gains `'mealCard'`. `PAYMENT_MODES` adds `{ code: 'mealCard', name: 'Meal Card', icon: 'card' }` after Wallet. The icon is the shared card icon, as Credit Card and Debit Card already share one. Nothing in the app branches on `systemCode` or keeps an exhaustive per-mode map, so no other code changes. The "six" comments are updated in the model, `PaymentModeList` and architecture §2.2.
- **Sheet and import (git-ignored, `src/dev/`).**
  - `payment-instruments.md` has one `## <mode>` heading and table per mode, the rules, and Pluxee pre-filled under Meal Card.
  - `importPaymentInstruments.ts` reads the sheet with Vite's `?raw` import. `parseSheet` keeps table rows that have a nickname, each under the nearest `## ` heading, and skips header, separator and empty rows.
  - Each row is added through `MetadataService.addItem`, so the app's own validation applies. Rows already there are skipped. Archived ones are restored. A failed check is reported as rejected, with the reason. Each row re-reads its group, so a nickname repeated in the sheet is skipped the second time.
  - Data made before Meal Card existed has no such mode. The import adds any missing fixed mode exactly as `buildSeedMetadataGroups` builds it, so a device set up after F1a needn't be cleared again.
- **Scratch verification** (fresh dev server on port 5181, Chrome, removed afterwards), 3 of 3 passed:
  - A fresh device adds 1 instrument (Pluxee), and a second run adds 0.
  - With the Meal Card group deleted, the import logs "Payment modes added: Meal Card.", adds Pluxee, and shows the seven modes in order.
  - `parseSheet` handles stray rows, headers, separators, empty rows and unknown headings.
- **Verification.**
  - `tsc -b` and lint are clean, and 251 unit tests pass.
  - Full e2e: 255 passed, 2 failed.
    - "Instrument nicknames must be unique": the known "A instrument" copy failure.
    - "Creating a yearly rule": the unlock wait ran out under the 20-minute parallel load, and the scenario passed alone. Logged in `deferred-work.md` as an F1a-era e2e timing issue.

## Review Triage Log

Inline Blind Hunter pass at the user's choice (no subagents). The changes total 17.6 kB, so N = min(floor(sqrt(17.6) + 1), 10) = 5.

- **false: the import writes the Meal Card group past `MetadataService`, so it might skip the outbox.** F1c puts outbox writes in the repository layer (architecture §10), and `metadataRepository.save` is exactly that layer. There is no outbox yet.
- **false: other code may need a case for the new mode.** `systemCode` and `PaymentModeCode` appear only in the model and the seed (grep), and `tsc -b` is clean.
- **false: a nickname listed twice under one mode could give a confusing error.** Each row re-reads its group, so the second copy reports "already there — skipped".
- **low (reject): Meal Card uses the same icon as Credit Card and Debit Card.** Icons are already shared (Credit and Debit; UPI, Cash and Wallet), and each mode's name sits beside its icon.
- **low (reject): re-running the import restores an instrument archived after an earlier run.** It happens only if the row is still in the sheet, and the report names it "restored". The rules import already restores archived categories the same way.
- **low (reject): a restored or skipped instrument keeps its old last 4 even if the sheet differs.** The sheet says to edit existing instruments in Master Data, and an import that overwrites would be a sync tool in its own right.
- **low (reject): the import's rejected path has no automated test.** It's a git-ignored personal tool, the validation it relies on (`addItem`) is unit-tested, and the scratch run covered adding, skipping, a missing mode and parsing.

