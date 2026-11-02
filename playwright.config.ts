import { defineConfig } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

// The Gherkin features are the UI contract (features/README.md); playwright-bdd turns each
// scenario into a Playwright test. @unit scenarios can't be reached through the UI.
const testDir = defineBddConfig({
  features: '_bmad-output/planning-artifacts/features/*.feature',
  steps: 'e2e/**/*.ts',
  outputDir: 'e2e/.features-gen',
  tags: 'not @unit',
});

const PORT = 5179;

export default defineConfig({
  testDir,
  fullyParallel: true,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e/report' }]],
  outputDir: 'e2e/test-results',
  expect: { timeout: 5_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Playwright's bundled Chromium doesn't support macOS 13; drive the installed Chrome.
    channel: 'chrome',
    // finoPlanner is a phone-first app: a phone-sized viewport is the default.
    viewport: { width: 390, height: 844 },
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // A production build, as users get it (dev mode's StrictMode double-runs effects).
  // --mode e2e keeps the base path at '/'.
  webServer: {
    command: `npx vite build --mode e2e --outDir e2e/dist --emptyOutDir && npx vite preview --mode e2e --outDir e2e/dist --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
