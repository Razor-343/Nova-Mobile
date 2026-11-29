import { defineConfig } from '@playwright/test';
// Browser checks (ISL-18). `dev` serves the source (exposes window.__game for scripted jumps); `prod` serves the production
// build under a subpath, as GitHub Pages does. Run `npm run build` first.
export default defineConfig({
  testDir: 'e2e', timeout: 120_000, retries: 0, workers: 1,
  use: { launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: [
    { command: 'npx vite --port 5191 --strictPort', url: 'http://localhost:5191/', reuseExistingServer: false },
    { command: 'node e2e/serve-subpath.mjs', url: 'http://localhost:5192/healthz', reuseExistingServer: false },
  ],
});
