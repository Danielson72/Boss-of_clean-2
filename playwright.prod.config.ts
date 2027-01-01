import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e-prod',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60000,
  reporter: [['list'], ['json', { outputFile: 'test-results/prod-e2e.json' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'https://bossofclean.com',
    serviceWorkers: 'block',
    // Raw traces include auth requests and session cookies. Attach masked evidence instead.
    trace: 'off',
    screenshot: 'off',
  },
})
