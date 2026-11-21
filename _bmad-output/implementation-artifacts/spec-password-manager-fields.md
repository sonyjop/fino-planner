---
title: 'Passphrase fields that work with any password manager'
type: 'feature'
created: '2026-11-21'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The user wants the passphrase kept in whatever password manager they use (iCloud Keychain, Google Password Manager, others) and recoverable from there, on iPhone, Android and Mac alike. The passphrase fields carried no `autocomplete` markings, so saving and filling were hit and miss.

**Approach:** Use the web's standard markings only; the app talks to no password manager. Set-up fields are `new-password`, the unlock field is `current-password`, a fixed visually hidden account name "finoPlanner" accompanies them, and the set-up screen tells the user to save the passphrase in their password manager.

</frozen-after-approval>

## Implementation Notes

- `UnlockScreen.tsx`: `autoComplete` on the three fields; a read-only, offscreen `autocomplete="username"` input holding `APP_NAME` (offscreen, not `display:none`, which password managers ignore); a second set-up hint line. `UnlockScreen.module.css`: `.accountName`.
- `auth.feature`: three scenarios (set-up hint, set-up markings, unlock markings); two new steps in `common.steps.ts`.
- Saving and filling can't be tested in Playwright's browsers, which have no password manager: check by hand on the iPhone, the Mac and an Android device. A saved entry belongs to the app's web address.
- Google Password Manager is encrypted with Google-held keys unless on-device encryption is turned on, which matters once the data sits in Firebase.
- Review skipped: small. Verification: `tsc -b` and eslint clean; 252 unit tests; auth e2e 26 of 26. Full e2e deferred to the end of the batch at the user's choice.
