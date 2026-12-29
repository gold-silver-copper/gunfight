import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  timeout: 240_000,
  expect: { timeout: 60_000 },
  workers: 1,
  outputDir: 'test-results',
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:8080', viewport: { width: 1280, height: 800 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: { command: 'node tools/serve.mjs 8080', url: 'http://localhost:8080/', reuseExistingServer: false },
});
