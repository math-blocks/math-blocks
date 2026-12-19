// End-to-end tests of the demo pages. They run against a production build of
// the demo, served by `vite preview`, so they also catch problems that only
// show up once the demo is bundled.
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

// The specs the desktop projects leave out: the React Native demo's smoke
// test, which has its own config, playwright.native.config.ts, and the touch
// specs, which only the mobile projects run.
const DESKTOP_IGNORE = ['native-demo/**', 'mobile/**'];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: DESKTOP_IGNORE,
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      testIgnore: DESKTOP_IGNORE,
    },
    // WebKit is the engine behind Safari.
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
      testIgnore: DESKTOP_IGNORE,
    },
    // Phones, with touch, a phone-sized viewport and a phone's user agent.
    // They run only the specs in mobile/: the other specs drive the editors
    // with a mouse and keyboard shortcuts, which phones don't have. WebKit's
    // emulation isn't iOS Safari, so a real phone still needs checking by
    // hand.
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 7'] },
      testMatch: 'mobile/**/*.spec.ts',
    },
    {
      name: 'mobile-webkit',
      use: { ...devices['iPhone 15'] },
      testMatch: 'mobile/**/*.spec.ts',
    },
  ],
  webServer: {
    command: `pnpm build-demo && pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
