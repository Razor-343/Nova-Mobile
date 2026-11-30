import { defineConfig } from '@playwright/test';
const port = process.env.E2E_PORT ?? '5391';
export default defineConfig({
  testDir: '/paperclip/instances/default/projects/26e9b813-b399-4cfa-b435-bfb585767d60/99bdccba-b39a-4ad5-b260-100859967673/isl62-wt/e2e', timeout: 120_000, retries: 0, workers: 1,
  use: { launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: [{ command: `npx vite --port ${port} --strictPort`, url: `http://localhost:${port}/`, reuseExistingServer: false, cwd: '/paperclip/instances/default/projects/26e9b813-b399-4cfa-b435-bfb585767d60/99bdccba-b39a-4ad5-b260-100859967673/isl62-wt' }],
});
