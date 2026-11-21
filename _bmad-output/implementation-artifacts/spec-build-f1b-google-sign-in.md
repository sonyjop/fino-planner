---
title: 'Build F1b: Google sign-in and the cloud key profile'
type: 'feature'
created: '2026-11-21'
status: 'done'
baseline_commit: 'a18cb39b6f83beeb337f3cff2ff506aa39222635'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
  - '{project-root}/_bmad-output/planning-artifacts/features/README.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Everything lives on one device, protected by a passphrase. Sync (F2, F3) needs to know whose data it is (`/users/{uid}`) and a second device must derive the same key from the same passphrase.

**Approach:** Firebase Auth with Google sign-in (the `fino-planner-dev` config already in `.env`). Signing in is required and comes first: a device with no local profile shows "Continue with Google", then either creates a passphrase (new account) or asks for the existing one (account already has a cloud profile). Only the key profile `{ kdf, iterations, salt, verificationHash }` is uploaded, to `/users/{uid}`, create-only. Every later open unlocks with the passphrase alone, from the local profile, with no network. The passphrase and key are never stored (architecture §8.2, §10).

**Decisions (2026-11-21):** Sign-in first, no signed-out mode. Google is the only provider in F1b, but nothing else knows it: the Firebase `uid` is the only identity (never the email), so other providers (Microsoft, email link) can be added later without touching the rules, the profile or the passphrase flow. Popup sign-in, started by a tap (works in Safari; redirect is unreliable across origins). The Firebase SDK loads only when a device has no local profile. A device with a passphrase profile but no linked account is told to clear site data (clean-DB policy; the January rules are re-imported after). Passphrase reset is not offered: the dev project is wiped from the console.

## Boundaries & Constraints

**Always:** upload nothing but the key profile; the passphrase and key never leave memory; unlock needs no network once a profile is linked; web standards and Firebase Auth only (platform-neutral); the sign-in bypass exists only in `--mode e2e` and must be absent from every other build.

**Never:** outbox, sync or any data upload (F1c, F2); updating or deleting the cloud profile; a signed-out mode; migrating old profiles; Analytics.

## I/O & Edge-Case Matrix

| Scenario | State | Expected |
|---|---|---|
| First run | no local profile, not signed in | "Continue with Google" |
| New account | signed in, no cloud profile | passphrase set-up (as F1a) → profile uploaded → local profile `{…, uid}` → unlocked |
| Second device | signed in, cloud profile exists | "Enter the passphrase you set on your other device"; right → profile saved locally, unlocked; wrong → "Incorrect passphrase." |
| Later open | local profile with `uid` | passphrase only; works offline |
| Wrong account | set-up or join step | "Signed in as {email} · Use a different account" signs out, back to sign-in |
| Offline sign-in | no network | "Sign-in needs an internet connection." |
| Popup closed | user cancels | back to sign-in, no error |
| Upload fails | offline or error after set-up | "Couldn't save — try again."; key dropped, no local profile |
| Lost race | profile created elsewhere meanwhile | not overwritten; switches to the second-device step |
| No link | local profile without `uid` | "clear site data" message (as the F1a old-profile message) |

</frozen-after-approval>

## Code Map

- `src/services/CryptoService.ts`, `src/models/KeyProfile.ts` -- reuse unchanged; `setUpPassphrase` returns the profile to upload.
- `src/repositories/dexie/db.ts` -- `AuthConfigRecord` gains `uid: string` (no schema bump).
- `src/services/AuthService.ts` -- `profileState`: a record lacking `uid` is `outdated`. New `joinWithPassphrase(passphrase, cloudProfile, uid)` and `setUpPassphrase(passphrase, uid)` (uploads first, then saves, then unlocks; locks the key if the upload fails).
- `src/services/identity/` (new) -- `IdentityService` interface `{ signIn(providerId): {uid,email?,providerName}, signOut(), currentUser(), fetchProfile(uid), createProfile(uid, profile) }`; `firebaseIdentity.ts` (`firebase/app`, `firebase/auth`, `firebase/firestore/lite`, loaded by dynamic `import()`; config from `import.meta.env.VITE_FIREBASE_*`); `fakeIdentity.ts` (user `e2e-user@example.test`, "cloud" in `localStorage`). `index.ts` picks `fakeIdentity` only when `import.meta.env.MODE === 'e2e'`, so other builds drop it.
- `src/screens/Auth/UnlockScreen.tsx` -- modes `signin | setup | join | unlock | outdated`; sign-in buttons built from a provider list (one entry, Google); "Signed in as" bar on `setup` and `join`, showing the provider's name when there is no email. Reuse the existing set-up form and password-manager markings.
- `firestore.rules` (new) -- `/users/{uid}`: owner may read and create; no update, no delete.
- `vite.config.ts`, `package.json` -- CSP gains the Google/Firebase sign-in origins (`script-src` apis.google.com, `connect-src` googleapis.com, `frame-src` and `connect-src` the project's `authDomain`); `npm install firebase`; the e2e dev-server command gets `--mode e2e` (`playwright.config.ts`).
- `auth.feature`, `e2e/support/app.ts`, `e2e/steps/common.steps.ts` -- sign-in steps; `unlock()` taps "Continue with Google" first; a step that sets up a first device in a second browser context and copies its fake cloud, for the second-device scenarios.
- Don't change: encrypting repositories, `AutoLock`.

## Tasks & Acceptance

**Execution:**
- [x] `auth.feature` + steps -- scenarios for each matrix row, tests first -- the contract
- [x] `src/services/identity/*` -- interface, Firebase and fake implementations, mode switch
- [x] `AuthService.ts`, `db.ts` + unit tests -- uid link, upload-first set-up, join, outdated rule, key dropped on failed upload
- [x] `UnlockScreen.tsx` -- the five modes and the account bar
- [x] `vite.config.ts`, `playwright.config.ts`, `firestore.rules`, `package.json` -- CSP, e2e mode, rules, dependency
- [x] `architecture.md` §8.5, §10, README of features -- record the flow

**Acceptance Criteria:**
- Given no local profile, when the app opens, then only "Continue with Google" is offered and no data is readable.
- Given sign-in with no cloud profile, when I create a passphrase, then exactly the four key-profile fields are written to `/users/{uid}` and the app unlocks.
- Given a device linked to my account, when I reload offline, then the passphrase alone unlocks it.
- Given a build made without `--mode e2e`, then it contains no fake identity code.

## Design Notes

Create-only rules make the first-writer race safe without a transaction: a losing write is denied, the app re-reads, finds the winner's profile and joins it. `firestore/lite` is enough for one document; F2 swaps in the full SDK for live listeners.

## Verification

**Commands:**
- `npx tsc -b && npx eslint . && npx vitest run` -- expected: clean, all pass
- `npm run e2e` -- expected: all pass, with the fake identity
- `npx vite build && grep -rl "e2e-user@example.test" dist` -- expected: no match

**Manual checks (need the dev Firebase console set up):**
- In the Firebase dev project: enable the Google provider, add `localhost` and the GitHub Pages domain to Authorized domains, publish `firestore.rules`.
- `npm run build && npm run preview`: sign in with a real Google account, set a passphrase, confirm `/users/{uid}` holds only the four fields, and the browser console shows no CSP violations.
- Repeat on a second browser or device: sign in, enter the passphrase, unlock. Then try an iPhone and Android.

## Review Triage Log

The three independent reviewer layers were not run (they need subagents; none were launched). This is the author's own pass over the diff, so it is weaker than that review.

- `vite.config.ts` built `https://undefined` into the policy when the auth domain was missing — low, real; patched: the config throws with the variable's name.
- Google's popup may load more origins than the policy allows (the sign-in script loads others from apis.google.com, and might add frames) — maybe-false, medium if true; nothing here can sign in to Google. Settled by the manual check on `npm run build && npm run preview`; deferred.
- With the rules unpublished, sign-in ended in "Couldn’t sign in — please try again." — rejected as low at first, then hit on the first real sign-in (2026-11-21, 403 permission-denied on the profile lookup); patched: a denied lookup now says "Signed in, but the cloud storage refused access. The rules may not be published yet.", with a scenario.
- A device already signed in to Firebase but with no local profile and no connection shows sign-in with the offline message — low, rejected: it is the intended offline behaviour for a new device.
