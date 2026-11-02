import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

// 'node' by default — the service/repository layer this app leans on for logic is DOM-free.
// Component tests opt into jsdom per-file with a `// @vitest-environment jsdom` docblock.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    // e2e/ holds the Playwright suite (npm run e2e), not Vitest tests.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
