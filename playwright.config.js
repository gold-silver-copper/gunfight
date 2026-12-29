import { defineConfig } from '@playwright/test';

const browser = process.env.PAGES_BROWSER;
const launchOptions = {
  chromium: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] },
  firefox: { firefoxUserPrefs: { 'webgl.force-enabled': true } },
  webkit: {},
};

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
    // Under a path, as on a site it shares with others: nothing may ask for the root.
    baseURL: 'http://localhost:8080/gunfight/', viewport: { width: 1280, height: 800 },
    launchOptions: launchOptions[browser ?? 'chromium'],
  },
  webServer: {
    command: browser ? 'python3 -m http.server 8080 --bind 127.0.0.1 --directory _site' : 'node tools/serve.mjs 8080 /gunfight/',
    url: 'http://localhost:8080/gunfight/', reuseExistingServer: false,
  },
});
