---
title: 'Every real build gets the GitHub Pages base path'
type: 'bugfix'
created: '2026-11-21'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `vite build --mode prod` (the v1.0.0 build that loads `.env.prod`) got base `/` instead of `/fino-planner/`, because the config only used the GitHub Pages path when `mode === 'production'`. The release would have shipped with broken asset links. Harmless until the release pipeline exists.

**Approach:** Choose the base from what is being run, not from the mode's name: every build, and the preview of one, uses `/fino-planner/`; only the dev server and the e2e mode use `/`.

</frozen-after-approval>

## Implementation Notes

- New `src/config/basePath.ts` (`basePath({ command, mode, isPreview })`), used by `vite.config.ts`; listed in `tsconfig.node.json`. Preview must follow the build's base, so `isPreview` counts as a build.
- `src/config/basePath.test.ts` pins the four cases. Real builds in `prod`, `production` and `e2e` modes gave `/fino-planner/`, `/fino-planner/` and `/` asset paths.
- Review skipped: small config fix. Verification: `tsc -b` and eslint clean; unit tests pass; e2e smoke (production and dev-server projects) 4 of 4. Full e2e deferred to the end of the batch.
