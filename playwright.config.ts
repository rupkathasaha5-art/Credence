import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4181'

export default defineConfig({
  testDir: 'e2e',
  workers: 2,
  use: {
    baseURL,
    channel:
      process.env.PLAYWRIGHT_CHANNEL ?? (process.platform === 'win32' ? 'chrome' : undefined),
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run dev:local -- --test',
    url: baseURL + '/api/health',
    timeout: 120_000,
    reuseExistingServer: false,
  },
})
