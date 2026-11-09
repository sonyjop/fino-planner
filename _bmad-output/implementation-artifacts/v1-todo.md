# finoPlanner — before calling it v1

Agreed with Sony on 2026-11-06: fix these, then treat the app as v1 and start entering real data.
Accounts, transfers, FDs and investments follow as v2 (with John, the PM).

- [ ] **1. Encrypted backup: export and import.** Data lives only in one browser on one device.
  Safari on iPhone can delete a site's data after 7 days without a visit, and a forgotten
  passphrase loses everything by design.
- [ ] **2. Ask before deleting** a transaction or a rule. Today one tap deletes it.
- [ ] **3. Two known screen bugs:** ~~the tab bar scrolls off long screens~~ (fixed
  2026-11-09 with the off-screen sheet bug: the app frame is now the window's height), and the
  duplicate-name message reads "A instrument with this name already exists…" — still failing in
  the e2e suite.
- [x] **4. Forms pre-select "Housing › House Rent".** Fixed 2026-11-09: both forms start empty. An untouched picker files the entry as
  rent. Start empty and require a choice (see `deferred-work.md`).
- [ ] **5. Rename "Projected Balance".** It is only this month's income minus expenses, not an
  account balance (e.g. "Net this month").

Also queued, after these: easier category add/remove on Master Data (`deferred-work.md`), and
"Paid with" listing only instruments already added, so a new user sees just Cash (manual test,
bug 3, 2026-11-07): show every payment mode, with an add-one hint under empty ones.

In progress first: Build A, the recurring-rule algorithm rework (manual test bugs 1, 2 and 4);
then Build B, skipped months and paying one transaction with several instruments.
