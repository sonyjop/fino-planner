---
title: 'Export and import data'
type: 'feature'
created: '2026-12-23'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** All data lives on one phone, encrypted under a passphrase that can be forgotten, with no backup and no sync yet. Starting over loses everything.

**Approach (asked for 2026-12-23):** A Settings tab with Export data (one JSON file with everything, not encrypted, as asked) and Import data (replaces everything on the device). No change-passphrase or reset flow was asked for.

</frozen-after-approval>

## Implementation Notes

- The file: `{ app: 'finoPlanner', format: 1, exportedAt, metadataGroups, ruleGroups, ruleVersions, transactions }`, decrypted domain objects. FY summaries are derived and left out. A newer `format` is refused.
- Export goes through the share sheet on a phone (coarse pointer and file sharing supported) and a download elsewhere; closing the sheet is not an error. "Last exported" is kept in `localStorage` (a convenience only).
- Import checks the whole file first (shape, types, unique ids, rule versions pointing at a rule in the file) and writes nothing if anything is wrong; two taps ("Replace everything", "Replace permanently") before it replaces. The replace is one Dexie transaction over every table (records encrypted beforehand, because a browser closes an IndexedDB transaction that waits on Web Crypto); a failure leaves the old data. Imported records are encrypted with the importing device's key. The FY summary table is cleared and rebuilds on read.
- Not built: a "forgot passphrase" flow. Starting over today means clearing the site's data and deleting the account's key profile (`users/{uid}`) in the Firebase console, because the rules allow create and read only; then sign in, set a new passphrase and import. An in-app version needs a delete rule (deferred).
- Settings is a fifth tab; the tab labels use 0.7 rem so "Master Data" stays on one line.
