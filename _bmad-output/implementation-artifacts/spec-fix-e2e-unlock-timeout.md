---
title: 'E2E unlock waits for the slower 600,000-iteration key'
type: 'bugfix'
created: '2026-11-21'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Since Build F1a, setting up or unlocking the passphrase runs 600,000 PBKDF2 iterations. In a full parallel e2e run the browser is loaded, and the 5-second `expectScreen('Cashflow')` wait after submitting the passphrase can run out. "Creating a yearly rule" failed this way on 2026-11-13 and passes alone.

**Approach:** Test-only. In `e2e/support/app.ts`, give the wait for Cashflow after a passphrase set-up or unlock a longer timeout, and widen the whole-unlock retry to fit it. No app code, no Gherkin change.

</frozen-after-approval>

## Implementation Notes

- `e2e/support/app.ts`: `setUpPassphrase` and `unlockWith` wait 20 s for Cashflow (`KEY_DERIVATION_WAIT`); the whole-unlock retry window is 45 s (`UNLOCK_RETRY_WINDOW`); `expectScreen` takes an optional timeout.
- `playwright.config.ts`: test timeout 60 s (default 30 s was shorter than the new retry window).
- Review: the blind-hunter layer was skipped. The change is test-only and about 12 lines, and the full suite is the check.
- Verification: `tsc` on `e2e/tsconfig.json` clean; full e2e 256 passed, 1 failed, in 11.4 min. The one failure is the known "A instrument" message ("Instrument nicknames must be unique within a payment mode"), which is the next item. "Creating a yearly rule" passed.
