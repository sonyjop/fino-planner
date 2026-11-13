---
title: 'Build F1a: security hardening before sync'
type: 'feature'
created: '2026-11-13'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'ebdafde0ae11682dd741efb0eaf8a45186341950'
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
  - '{project-root}/_bmad-output/planning-artifacts/features/README.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Before any data leaves the device (F1b/F2), the local protection is too weak for a cloud copy: PBKDF2 runs 210,000 iterations with the count hard-coded (raising it later would mean re-encrypting the cloud copy), an 8-character passphrase is accepted with no strength feedback, an unlocked app stays unlocked indefinitely, and the page has no Content Security Policy (architecture §8.2, §10 "Before any data leaves the device").

**Approach:** One PBKDF2-SHA256 derivation at 600,000 iterations gives a master secret; HKDF-SHA256 splits it into the verification hash and the AES-GCM data key. The profile stores the KDF name, iteration count, salt and verification hash, and unlock uses the stored values. Set-up requires at least 12 characters and shows a strength hint. The app locks itself after time in the background or idle. Builds carry a strict CSP meta tag. Existing local data is not migrated (clean-DB policy): a device whose profile lacks the KDF fields is told to clear site data. A one-step, uncommitted re-import restores the user's 17 January rules afterwards.

**Decisions:** Locking reloads the page: memory (key, decrypted stores, open sheets) is dropped entirely, and the unlock screen follows; unsaved sheet edits are lost. Auto-lock (decided 2026-11-13): after **5 minutes in the background** (checked on return) or **10 minutes without a tap, key press or scroll**. Spec kept whole at ~1,800 tokens at the user's choice.

## Boundaries & Constraints

**Always:** key material only in memory; one derivation per unlock; CSP lists only origins the app uses today (F1b adds the Firebase ones); timing logic is pure and unit-tested with injected time.

**Never:** Firebase, sign-in, outbox (F1b, F1c); migrating old profiles or data; new runtime libraries; committing the personal rule list (it holds real amounts; the repo will be public).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected |
|---|---|---|
| Set-up | 13-char passphrase | profile `{kdf:'PBKDF2-SHA256', iterations:600000, salt, verificationHash}`; unlocked |
| Too short | 11 characters | "Use at least 12 characters."; still locked |
| Hint | typing during set-up | <12: "At least 12 characters (N so far)"; <5 distinct chars: "Weak — avoid repeated characters."; ≥16 chars or ≥3 kinds (lower, upper, digit, other): "Strong"; else "Fair — a longer phrase is stronger." |
| Unlock | stored iterations | derivation uses the stored count, not the constant |
| Old profile | record without `kdf`/`iterations` | "This device holds data from an older version of finoPlanner. Clear this site's data to start again."; no derivation |
| Background, short | hidden < grace | stays unlocked |
| Background, long | hidden ≥ grace, then visible | reload → unlock screen |
| Idle | no tap/key/scroll for the idle limit | reload → unlock screen |
| CSP | production build | meta CSP present; no violations while using the app |

</frozen-after-approval>

## Code Map

- `src/services/CryptoService.ts` -- `PBKDF2_ITERATIONS` → `DEFAULT_KDF`; replace the two `deriveBits(…'verify'|'data')` PBKDF2 calls with one PBKDF2 to 256 bits, imported as an HKDF key, then HKDF `info` 'verify'/'data'. `setUpPassphrase` returns the full profile; `unlock(passphrase, profile)`.
- `src/repositories/dexie/db.ts` -- `AuthConfigRecord` gains `kdf: 'PBKDF2-SHA256'` and `iterations: number` (no schema bump: only `id` is indexed).
- `src/services/AuthService.ts` -- `hasPassphraseSet` → `profileState(): 'none'|'current'|'outdated'`; `unlock` refuses `outdated`. `lock()` reloads.
- `src/domain/passphrase.ts` (new) -- `MIN_PASSPHRASE_LENGTH = 12`, `passphraseHint(text)`.
- `src/services/AutoLock.ts` (new) -- `startAutoLock({ now, onLock, backgroundMs, idleMs })`: records `hiddenAt` on `visibilitychange`, locks on return when elapsed ≥ grace; idle timer reset by `pointerdown`/`keydown`/`scroll`/`wheel` (passive, capture), checked on a 15 s interval against `now()`; returns a stop function.
- `src/app/App.tsx` -- start auto-lock while unlocked (effect), stop on unmount.
- `src/screens/Auth/UnlockScreen.tsx` -- 12-char check, hint under the field (`aria-live="polite"`), outdated-profile message with no form.
- `vite.config.ts` -- build-only plugin injecting `<meta http-equiv="Content-Security-Policy">`: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`. Dev server stays without (HMR uses inline scripts).
- `src/test/dbTestUtils.ts` -- unchanged call; verify it still passes.
- `e2e/support/app.ts`, `e2e/steps/common.steps.ts` -- `DEFAULT_PASSPHRASE` "correct horse" (13) still valid. New steps: hide/show the page (`visibilityState` override + event), "N minutes pass" (`page.clock`), seed an old profile, collect CSP violations.
- Reuse, don't change: encrypting repositories (they only call `encrypt`/`decrypt`).

## Tasks & Acceptance

**Execution:**
- [x] `_bmad-output/planning-artifacts/features/auth.feature` -- update the 8-char scenario to 12; add hint, outdated-profile, background, idle and CSP scenarios -- tests first.
- [x] `src/services/CryptoService.test.ts`, `src/services/AuthService.test.ts`, `src/domain/passphrase.test.ts`, `src/services/AutoLock.test.ts` (new) -- cover the matrix; HKDF outputs differ; wrong passphrase false; stored iterations honoured.
- [x] e2e steps -- as in the Code Map.
- [x] Production code -- per the Code Map.
- [x] `src/dev/importJanuaryRules.ts` (new, untracked) + `.gitignore` gains `src/dev/` -- the 17 rules exactly as last imported (start 2026-11-01, day 5, monthly, no end), creating missing categories; skips names that exist; run by one console paste.
- [x] `_bmad-output/planning-artifacts/architecture.md` §8.2/§8.4, `deferred-work.md` -- record the KDF shape; log that `--mode prod` builds get base `/` (vite.config checks `mode === 'production'`).

**Acceptance Criteria:**
- Given a fresh device, when the passphrase is created, then one 600,000-iteration derivation runs and the profile stores it.
- Given the e2e production project, when every scenario runs, then none reports a CSP violation.

## Implementation Notes

- Implemented inline. Tests first: 16 new or changed scenarios in `auth.feature`, plus unit tests for the hint (7), `CryptoService` (5), `AuthService` (3) and `AutoLock` (10).
- **Key:** `KeyProfile` lives in `src/models/KeyProfile.ts`; `AuthConfigRecord` extends it. HKDF reuses the profile salt. `setUpPassphrase(passphrase, iterations = 600_000)` takes a count so that tests can run fast. `setUpTestDatabase` uses 1,000, because only the `CryptoService` and `AuthService` tests check the real count. One 600k derivation takes about 0.7 s on this 2017 Intel Mac (about 2 s under a parallel test run).
- **Auto-lock:** `startAutoLock` takes an optional `now` and checks idle time every 15 s, skipping the check while hidden. Coming back counts as activity. The e2e steps move Playwright's fixed clock (`setFixedTime`) and then `fastForward` it, which fires the interval at the new time. A scratch check confirmed that `fastForward` alone leaves a fixed `Date.now` unchanged.
- **CSP:** a build-only plugin adds the policy as the first tag in `<head>`, before the entry script. The `app` fixture fails any scenario whose console reports a Content Security Policy violation, so the whole production project checks the policy.
- **Re-import:** `src/dev/importJanuaryRules.ts` (git-ignored) is the 2026-11-09 import exactly as the user edited it, recovered from the session's file history. A scratch Playwright run on a fresh dev server with the new key added 17 rules, and a second run added 0. After a reload, November plans ₹1,90,019. The open Cashflow screen doesn't refresh after a console import, so the instructions say to reload.

## Spec Change Log

## Review Triage Log

Inline pass covering the blind, edge-case and verification-gap lenses. The diff is 55.4 kB, so N = min(floor(sqrt(55.4) + 1), 10) = 8.

- **medium (patch): passphrase bytes aren't Unicode-normalized.** The same accented passphrase typed on another keyboard can arrive as NFD rather than NFC. F1b's second device would then derive another key and get "Incorrect passphrase", and the settings can't change once uploaded. Fixed: `deriveSecrets` encodes `passphrase.normalize('NFKC')`. Covered by the test "unlocks with the same passphrase typed in another Unicode form"; architecture §8.2 is updated.
- **false: the CSP violation detector might catch nothing.** A scratch Chrome page with the policy and two inline scripts plus two inline styles logged 4 of 4 messages containing "Content Security Policy", which the fixture's filter matches.
- **low (reject): the CSP meta precedes `<meta charset>`.** The charset must sit within the first 1,024 bytes; today it ends at about 420, and F1b's Firebase origins add about 250. That's unlikely to cross the limit, and moving the tag means string-matching the HTML.
- **low (reject): a back/forward-cache restore without `visibilitychange` could skip the background lock.** The idle check still locks within 15 s once 10 minutes have passed. Only an absence of 5–10 minutes via the Back button slips through, which is rare for an app opened from the Home Screen, and the fix adds `pageshow` handling.
- **low (reject): the device clock jumping backwards makes the away time negative, so the app doesn't lock.** Rare, and `performance.now()` pauses during sleep on iOS, so it isn't a fix.
- **low (reject): the app shows briefly before the reload when it returns after 5 minutes.** iOS's app-switcher snapshot shows the same screen anyway, so this is inherent to a web page.
- **low (reject): the outdated-profile message doesn't say how to clear site data.** The wording is fixed by the frozen matrix; the hand-over tells the user how.
- **low (reject): `setUpPassphrase(passphrase, iterations)` would let a caller create a weak profile.** The only callers outside tests pass nothing and get 600,000.
- **low (reject): no test shows auto-lock is off on the unlock screen.** If it ran there, it would only reload a screen that is already locked.
- **false: the idle timer misses dictation or paste from the context menu.** Both start with a tap, and taps fire `pointerdown`.

## Verification

**Commands:**
- `npx tsc -b --noEmit && npm run lint` -- clean
- `npx vitest run` -- all pass
- `npm run e2e` -- all pass except the known "A instrument" copy failure
