// A smoke test of the React Native demo (apps/native-demo) on the web. It
// runs against the app's static web export, which `pnpm e2e:native` builds
// first, served by `expo serve`. CI exports the app for every platform in an
// earlier step, then runs Playwright with this config directly.
import { defineConfig, devices } from '@playwright/test';

const PORT = 4174;

export default defineConfig({
  testDir: './e2e/native-demo',
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'off',
  },
  // Chromium only: the test checks that the app's wiring works on the web,
  // and the web demo's tests already cover the browsers' differences.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm --filter @math-blocks/native-demo exec expo serve --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
