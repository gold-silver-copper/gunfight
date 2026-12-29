import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  timeout: 100_000,
  expect: { timeout: 30_000 },
  workers: 1,
  // A page that does not come up fails every test the same way: stop early.
  maxFailures: process.env.CI ? 6 : 0,
  outputDir: 'test-results',
  reporter: [['line']],
  use: {
    baseURL: 'http://localhost:8080', viewport: { width: 1280, height: 800 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: { command: 'node tools/serve.mjs 8080', url: 'http://localhost:8080/', reuseExistingServer: false },
});
