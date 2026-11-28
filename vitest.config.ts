import { defineConfig } from 'vitest/config';
// Unit tests only; browser checks in e2e/ run under Playwright.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } });
