import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E configuration for PanelForge Frontend.
 * Follows guidelines from .agents/skills/e2e-testing/SKILL.md
 */
const runningAudit = process.argv.some((a) => a.includes('audit'));

export default defineConfig({
  testDir: './e2e',
  testIgnore: runningAudit
    ? ['**/visual/**']
    : process.env.CI
      ? [
          // Cần API + Postgres thật, CI không có
          '**/06-real-db-collaboration.spec.ts',
          '**/11-v3-p0-flow.spec.ts',
          '**/12-col-flow1-personal.spec.ts',
          '**/13-col-flow2-collab.spec.ts',
          '**/14-writer-v3-flow.spec.ts',
          '**/15-p40-writer-entry.spec.ts',
          '**/audit/**',
          '**/visual/**',
        ]
      : ['**/audit/**', '**/visual/**'],
  timeout: 30000,
  expect: {
    timeout: 5000,
  },
  fullyParallel: false, // Run sequentially on local to avoid dev server CPU contention
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1, // 1 worker avoids multi-thread compile bottlenecks on Windows Vite dev
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 10000,
    navigationTimeout: 30000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: process.env.PW_SKIP_WEBSERVER
    ? undefined
    : {
        command: 'npm run dev',
        url: process.env.BASE_URL || 'http://localhost:3000',
        reuseExistingServer: true,
        timeout: 120000,
      },
});
