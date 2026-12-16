import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:3107';

export default defineConfig({
  testDir: './e2e/visual',
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: {
      animations: 'disabled',
      maxDiffPixelRatio: 0.01,
    },
  },
  use: {
    browserName: 'chromium',
    baseURL,
    locale: 'en-US',
    timezoneId: 'UTC',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'light-mobile', use: { colorScheme: 'light', viewport: { width: 390, height: 844 } } },
    {
      name: 'light-desktop',
      use: { colorScheme: 'light', viewport: { width: 1440, height: 900 } },
    },
    { name: 'dark-mobile', use: { colorScheme: 'dark', viewport: { width: 390, height: 844 } } },
    { name: 'dark-desktop', use: { colorScheme: 'dark', viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    // Load the config in memory so linked node_modules stays read-only.
    command: 'npm run dev -- --port 3107 --strictPort --configLoader runner',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_API_URL: `${baseURL}/api`,
      VITE_ENABLE_DARK_MODE: 'true',
    },
  },
});
