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
const DEV_PORT = 5180;

export default defineConfig({
  testDir,
  fullyParallel: true,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e/report' }]],
  outputDir: 'e2e/test-results',
  // Room for a slow passphrase unlock (e2e/support/app.ts) plus the scenario itself.
  timeout: 60_000,
  expect: { timeout: 5_000 },
  use: {
    // Playwright's bundled Chromium doesn't support macOS 13; drive the installed Chrome.
    channel: 'chrome',
    // finoPlanner is a phone-first app: a phone-sized viewport is the default.
    viewport: { width: 390, height: 844 },
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Every scenario, against a production build — what users get.
    { name: 'production', use: { baseURL: `http://localhost:${PORT}` } },
    // @dev-server scenarios again on the dev server: StrictMode runs effects twice there,
    // which exposes races (e.g. first-run seeding) that production hits only rarely.
    { name: 'dev-server', grep: /@dev-server/, use: { baseURL: `http://localhost:${DEV_PORT}` } },
  ],
  webServer: [
    {
      // --mode e2e keeps the base path at '/' and uses the sign-in stand-in.
      command: `npx vite build --mode e2e --outDir e2e/dist --emptyOutDir && npx vite preview --mode e2e --outDir e2e/dist --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // --mode e2e swaps Google sign-in for the test stand-in (src/services/identity).
      command: `npx vite --mode e2e --port ${DEV_PORT} --strictPort`,
      url: `http://localhost:${DEV_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
