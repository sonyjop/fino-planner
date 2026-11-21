# finoPlanner — before calling it v1

Agreed with Sony on 2026-11-06: fix these, then treat the app as v1 and start entering real data.
Accounts, transfers, FDs and investments follow as v2 (with John, the PM).

- [ ] **1. Encrypted backup: export and import.** Data lives only in one browser on one device.
  Safari on iPhone can delete a site's data after 7 days without a visit, and a forgotten
  passphrase loses everything by design. Not started; the plan puts it after the Firebase sync
  builds (architecture §10), so decide whether it should come sooner.
- [x] **2. Ask before deleting** a transaction or a rule. Done 2026-11-21: the first tap asks,
  the second ("Delete permanently") deletes, as in Master Data.
- [x] **3. Two known screen bugs.** The tab bar scrolling off long screens was fixed 2026-11-09
  with the off-screen sheet bug; the "A instrument" duplicate-name message was fixed 2026-11-21.
- [x] **4. Forms pre-select "Housing › House Rent".** Fixed 2026-11-09: both forms start empty.
- [x] **5. Rename "Projected Balance".** Done 2026-11-21: the card reads "Net this month".

Also queued: easier category add/remove on Master Data (`deferred-work.md`), and "Paid with"
listing only instruments already added, so a new user sees just Cash (manual test, bug 3,
2026-11-07): show every payment mode, with an add-one hint under empty ones.

Builds A and B (the recurring-rule rework, skipped months, several instruments per
transaction) are done. Next: the Firebase builds F1b to F4 (architecture §10), then the release
pipeline, migrations, backup and v1.0.0.
