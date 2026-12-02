import { defineConfig } from '@playwright/test';
// Local-only config for rendering the gallery sheets when the shared ports of playwright.config.ts are taken (another worktree's
// dev server). Starts one Vite server on 5391 and runs only the gallery spec against it:
//   GALLERY_BASE=http://localhost:5391 npx playwright test -c e2e/playwright.gallery-local.config.ts -g "gallery"
// CI does not use this file.
export default defineConfig({
  testDir: '.', testMatch: /gallery\.spec\.ts/, timeout: 120_000, retries: 0, workers: 1,
  use: { launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: [{ command: 'npx vite --port 5391 --strictPort', url: 'http://localhost:5391/', reuseExistingServer: false, cwd: '..' }],
});
