---
title: 'Build F1c + F2: the outbox and cloud backup (push to Firebase)'
type: 'feature'
created: '2026-12-23'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
  - '{project-root}/_bmad-output/planning-artifacts/features/README.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Everything lives on one phone. A lost, reset or broken phone loses it all, and a forgotten passphrase makes it unreadable. The account (F1b) only holds the key settings.

**Approach:** Every save also queues an upload (the outbox, F1c). While you are signed in and the app is unlocked and online, a push service uploads each changed record to your Firestore account, encrypted end to end (F2). Settings shows the state and has "Sync now". This is a backup: nothing is downloaded yet (pull and merge are F3, built straight after, and released together with this one).

**Decisions:**
- The outbox holds a pointer only (which record, upsert or delete, when). At upload time the service reads the record as it is now, decrypts it and encrypts the whole record for the cloud. So several edits to one record upload once, and nothing but ids and timestamps is in the clear in the cloud. Uploading therefore happens only while unlocked, which is the only time the app can be used anyway (locking reloads the page).
- Cloud shape (architecture §6.2, §10): `/users/{uid}/transactions/{id}`, `/rules/{ruleGroupId}` (the group with all its versions), `/metadata/{groupId}`. Each document is `{ id, changedAt, syncedAt, deleted, schemaVersion, cipherPayload, iv }`; nothing else. A delete leaves a document with `deleted: true` and no payload.
- Latest change wins: before overwriting, the push reads the cloud document and skips the upload if the cloud's `changedAt` is newer (that change reaches this device in F3).
- Records already on the phone before this build are queued once, on the first sync (a flag in a new `syncState` table).
- Sign-in stays required; the push uses the Firebase session. If there isn't one, Settings offers to sign in again.
- Export/import: an import queues everything it wrote and a deletion marker for everything it removed.

## Boundaries & Constraints

**Always:** the passphrase and key never leave memory; the cloud holds ciphertext, ids and timestamps only; local writes never wait for the network (the outbox write is in the same database transaction as the save); platform-neutral web standards (no background sync, no vendor APIs); the e2e stand-in for the cloud exists only in `--mode e2e` builds (as the sign-in stand-in does).

**Never:** pulling or merging (F3); changing the key profile or its rules; Analytics; uploading FY summaries (derived); a signed-out mode.

## I/O & Edge-Case Matrix

| Scenario | State | Expected |
|---|---|---|
| Save | unlocked, signed in, online | record uploaded within seconds; status "Synced" |
| Several edits | same record edited 3 times quickly | one upload, the latest content |
| Delete | record deleted locally | cloud document becomes `deleted: true`, payload gone |
| Rule change | rule edited or completed month recorded | the rule's group document and any changed transaction documents |
| Offline | no connection | saves work; status "N changes waiting · Offline"; uploads when back online |
| Cloud refuses | rules not published / permission denied | status "Cloud storage refused access", no retry storm; "Sync now" retries |
| Not signed in | Firebase session gone | status "Sign in to back up your data" with a button; changes keep waiting |
| Server newer | cloud `changedAt` is later than ours | upload skipped, entry dropped |
| Failure | other error | retry with backoff (2 s doubling to 5 min); status shows the waiting count |
| First sync | data from before this build | every record queued once, then uploaded |
| Import | file replaces the device's data | everything imported is queued; ids that vanished get deletion markers |
| Locked | after auto-lock | nothing uploads until unlock; entries stay queued |

</frozen-after-approval>

## Code Map

- `src/repositories/dexie/db.ts` -- `SyncOutboxEntry` becomes `{ localSeq, entityType: 'transaction' | 'rule' | 'metadata', entityId, op, createdAt, attempts, lastError? }` (payload dropped); index `[entityType+entityId]`; new `syncState` table `{ id: 'default', queuedExisting: boolean, lastSyncedAt? }` (Dexie version 6, additive).
- `src/repositories/dexie/outbox.ts` (new) -- `queueChange(entityType, entityId, op)` run inside the caller's transaction: replaces any waiting entry for that record (one per record).
- `DexieTransactionRepository`, `DexieRuleRepository.commit`, `DexieMetadataRepository`, `EncryptingDataTransferRepository.replaceAll` -- queue in the same transaction as the write (rule commit: the group; each transaction in the change set; delete: the group).
- `src/services/cloud/` (new) -- `CloudStore` seam: `putDocument(uid, collection, doc, ifNewerThan)` returning `written | skipped`; `firebaseCloudStore.ts` (Firestore lite `runTransaction`, errors translated like `IdentityError`), `fakeCloudStore.ts` (localStorage `finoPlanner.fake.cloud.docs`, flags for offline and denied), picked in `index.ts` by `import.meta.env.MODE === 'e2e'`.
- `src/services/SyncService.ts` (new) -- builds a cloud document from the current record (`cryptoService.encrypt`), drains the outbox in order, backoff, status; first-sync queueing of existing records; `syncNow()`.
- `src/stores/syncStore.ts` (new) -- `{ state, waiting, lastSyncedAt }` for the screen; `AppShell` starts the service on unlock and on `online` / `visibilitychange`.
- `src/screens/Settings/SettingsScreen.tsx` -- a "Cloud backup" card: status line, "Sync now", "Sign in again".
- `firestore.rules` -- `/users/{uid}/{collection}/{id}` for `transactions | rules | metadata`: owner may read, create and update, only the allowed fields; no delete. Published by hand in the console.
- `vite.config.ts` -- the content security policy already allows `*.googleapis.com`; verify only.
- `architecture.md` §5, §6.2, §10 -- the outbox is a pointer; cloud document shape; status states.
- Don't change: encryption of local records, auto-lock, the key profile.

## Tasks & Acceptance

**Execution:**
- [x] `cloud-backup.feature` + steps (stand-in cloud readable from the test) -- scenarios for each matrix row -- the contract
- [x] `db.ts`, `outbox.ts`, repository changes + unit tests -- one entry per record, same transaction, existing-data queueing
- [x] `services/cloud/*` + `SyncService` + `syncStore` + unit tests -- push, skip-if-newer, backoff, tombstones, status
- [x] `SettingsScreen`, `AppShell` -- the Cloud backup card and the triggers
- [x] `firestore.rules`, architecture notes, spec/README/deferred-work updates

**Acceptance Criteria:**
- Given I save a transaction while signed in and online, then its encrypted copy is in the cloud and no title, amount or category can be read from it.
- Given I am offline, when I save three things, then Settings says 3 changes are waiting, and after reconnecting they upload and it says Synced.
- Given I delete a record, then its cloud document is a deletion marker with no payload.
- Given data from before this build, then the first sync uploads all of it once.
- Given the rules aren't published, then the status says the cloud refused access and the app keeps working.

## Design Notes

Why a pointer outbox: the alternative stores the encrypted cloud copy in the entry when the record is saved, which doubles the encryption per save and fixes the content early (three edits become three uploads). Pointing at the record uploads its latest state once and needs the key only at upload time, which is when the app is unlocked anyway. Cost: a change made just before auto-lock uploads at the next unlock.

Free plan limits (20,000 writes a day) are far above personal use. The first upload of a year of data is a few hundred writes, sent a few at a time.

## Verification

**Commands:**
- `npx tsc -b && npx eslint . && npx vitest run` -- clean (apart from tests broken by an uncommitted seed edit, if still present)
- `npm run e2e` -- all pass, against the stand-in cloud
- `npx vite build && grep -rl "fakeCloudStore\|finoPlanner.fake" dist` -- no match

**Manual checks (need the console):**
- Publish the new `firestore.rules` in `fino-planner-dev`.
- On the live site or `npm run build && npm run preview`: save a transaction, see it appear under `users/{uid}/transactions` with only the allowed fields and a ciphertext payload; no content-security-policy errors in the console.
- Turn the phone's network off, save, turn it on: the status goes from "waiting" to "Synced".

## Implementation Notes (2026-12-23)

- Status lives in `SyncService` (`getStatus`/`subscribe`, read by `useSyncStatus` with `useSyncExternalStore`) instead of a Zustand store: stores import services, not the other way round.
- A new outbox entry (Dexie `creating` hook) schedules an upload after 400 ms; the `online` event and the page becoming visible schedule one at once; a failed attempt only updates its entry, so it can't re-trigger itself.
- One save can queue two entries: saving a transaction also stamps its sub-category as used (`firstUsedAt`), which queues that Master Data group. Settings counts both.
- A deletion marker is written only for a record the cloud already holds; a record saved and deleted before it ever uploaded sends nothing.
- `firebaseApp.ts` now owns the one Firebase app shared by sign-in and the backup; the SDK still loads lazily (own chunk, no new origin: Firestore lite uses `fetch` to `*.googleapis.com`, already allowed).
- Review layers not run (no subagents); own pass over the diff plus `cloud-backup.feature` (13 scenarios) and `SyncService.test.ts` (18 tests).
- Not verified against the real Firestore: publish the new `firestore.rules`, then check one upload in the console (manual checks above).
