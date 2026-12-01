import { defineConfig } from '@playwright/test';
// Browser checks (ISL-18). `dev` serves the source (exposes window.__game for scripted jumps); `prod` serves the production
// build under a subpath, as GitHub Pages does. Run `npm run build` first.
const DEV = process.env.E2E_DEV_PORT ?? 5191; // the dev-server port; set E2E_DEV_PORT when 5191 is taken
export default defineConfig({
  testDir: '.', testMatch: ['e2e/**/*.spec.ts', 'tests/e2e/**/*.spec.ts'], timeout: 120_000, retries: 0, workers: 1,
  use: { launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  // The 2552x1351 states get their own project (so their own worker and browser process): the software GPU process hung tearing down a context of that size after earlier tests.
  projects: [
    { name: 'default', grepInvert: /2552x1351/ },
    { name: 'large-viewport', grep: /2552x1351/ },
  ],
  webServer: [
    { command: `npx vite --port ${DEV} --strictPort`, url: `http://localhost:${DEV}/`, reuseExistingServer: false },
    { command: 'node e2e/serve-subpath.mjs', url: 'http://localhost:5192/healthz', reuseExistingServer: false },
  ],
});
