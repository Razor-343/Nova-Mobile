import { defineConfig } from 'vitest/config';
// Unit tests only; browser checks in e2e/ run under Playwright.
// Coverage (npm run test:coverage) gates the render-independent simulation: >=80% lines over every file in src/sim, imported or not.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup-clock.ts'],
    coverage: {
      provider: 'v8', include: ['src/sim/**/*.ts'], all: true, reporter: ['text-summary', 'text'],
      thresholds: { lines: 80, perFile: false },
    },
  },
});
