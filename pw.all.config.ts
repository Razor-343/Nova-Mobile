import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e-local', timeout: 120_000, retries: 0, workers: 1,
  use: { launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: [
    { command: 'npx vite --port 5391 --strictPort', url: 'http://localhost:5391/', reuseExistingServer: false },
    { command: 'node e2e-local/serve-subpath.mjs', url: 'http://localhost:5392/healthz', reuseExistingServer: false },
  ],
});
