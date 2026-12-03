import { defineConfig } from '@playwright/test';
// Browser checks (ISL-18). `dev` serves the source (exposes window.__game for scripted jumps); `prod` serves the production
// build under a subpath, as GitHub Pages does. Run `npm run build` first.
const DEV = process.env.E2E_DEV_PORT ?? 5191; // the dev-server port; set E2E_DEV_PORT when 5191 is taken
const PERF = /galaxy-scale\.spec\.ts$/; // frame-time / galaxy-size gates that compare runs against each other
export default defineConfig({
  testDir: '.', testMatch: ['e2e/**/*.spec.ts', 'tests/e2e/**/*.spec.ts'], timeout: 120_000, retries: 0, workers: 1,
  // Hang guards (ISL-151): the whole run is capped (a hung browser fails the run, it cannot stall it), each action/navigation
  // have their own caps, and a timed-out test's worker (and the browser it owns) is killed after `reporter` flushes; teardown may not linger.
  globalTimeout: process.env.CI ? 40 * 60_000 : 90 * 60_000, forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { actionTimeout: 30_000, navigationTimeout: 60_000, launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  // The 2552x1351 states get their own project (so their own worker and browser process): the software GPU process hung tearing down a context of that size after earlier tests.
  projects: [
    // The A/B perf comparison (every galaxy size is gated against the 180 baseline of the same session) must share one machine, so it is its own
    // project: CI shards the other two across jobs and runs this one whole in a single job (`--project=perf`).
    { name: 'default', retries: process.env.CI ? 1 : 0, grepInvert: /2552x1351/, testIgnore: PERF },
    { name: 'large-viewport', retries: process.env.CI ? 1 : 0, grep: /2552x1351/, testIgnore: PERF },
    { name: 'perf', testMatch: PERF },
  ],
  webServer: [
    { command: `npx vite --port ${DEV} --strictPort`, url: `http://localhost:${DEV}/`, reuseExistingServer: false },
    { command: 'node e2e/serve-subpath.mjs', url: 'http://localhost:5192/healthz', reuseExistingServer: false },
  ],
});
