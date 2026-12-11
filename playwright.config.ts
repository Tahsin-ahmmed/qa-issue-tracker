import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

/**
 * E2E tests run against a real Supabase project (never mocks). Configure the
 * variables documented in e2e/README.md (.env.e2e is loaded automatically).
 */
if (existsSync('.env.e2e')) process.loadEnvFile('.env.e2e')

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npm run dev -- --port 5173 --strictPort', url: baseURL, reuseExistingServer: true, timeout: 120_000 },
})
