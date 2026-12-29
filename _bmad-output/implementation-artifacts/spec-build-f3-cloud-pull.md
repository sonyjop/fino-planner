---
title: 'Build F3: pull and merge (download from Firebase)'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'dispatch'
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
  - '{project-root}/_bmad-output/planning-artifacts/features/cloud-pull.feature'
---

## Intent

**Problem:** F2 only uploads. A second device, a replacement phone or cleared site data cannot get the data back, and two devices never see each other's changes.

**Approach:** After sign-in and passphrase, a device that holds nothing downloads the account's data before showing anything. Every device then looks for newer documents (on unlock, when back online or to the front, on "Sync now", and every 60 seconds while open) and merges them, the later change to a record winning.

## Decisions

- **Order and cursor:** per collection, documents stored after the last `syncedAt` seen (`syncState.pulledUntil`), Master Data first so a transaction's sub-category exists. The cursor is rounded down to the millisecond, so a document may be fetched again; merging it again changes nothing.
- **Latest wins:** new `syncMeta` table (Dexie v7) holds each record's last change time on this device, written by `queueChange` and by every applied cloud change (deletions too). Incoming applies only if strictly later, which also makes a device's own uploads coming back no-ops. Applying drops the record's waiting upload. Records queued from before the outbox existed are stamped with their own `updatedAt`, not "now".
- **First load gate:** a device with no Master Data, transactions or rules and no earlier pull downloads before `loadMetadata()` seeds. Offline or failing: "Couldn’t load your data from your account…" with "Try again". Refused access (rules not published) carries on as a first device. Records that arrive are marked as already in the cloud (not re-uploaded).
- **Not live:** the Firestore lite SDK has no listeners; the one-minute poll stands in. Disclosed in architecture §10.
- **Rules** (`firestore.rules`) already allow reading one's own collections; no change.
- Unreadable documents (wrong key, damaged) are skipped, not fatal. Stored FY summaries are cleared after a pull that touched transactions or rules.
- UI: stores reload (`refreshAllStores`, shared with Import); a 4-second notice "Updated from another device" appears only when records changed here, never for the first download.

## Verification

`cloud-pull.feature` (10 scenarios, two browser profiles sharing the stand-in cloud), `SyncService.test.ts` (pull, merge rules, first-load gate), full e2e and unit suites. Not yet checked against real Firestore.
