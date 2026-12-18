import { defineConfig, devices } from '@playwright/test';

// Built app served by Express + in-memory MongoDB with sample people (port 4310),
// an empty server for first-Founder setup (4311), and Vite dev for the design preview (5174).
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4310',
    trace: 'retain-on-failure',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1024 } } },
  ],
  webServer: [
    {
      command: 'node server/src/dev/memory-server.ts --port 4310 --origin http://localhost:4310 --e2e',
      url: 'http://localhost:4310/api/health',
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command:
        'node server/src/dev/memory-server.ts --port 4311 --origin http://localhost:4311 --empty --e2e',
      url: 'http://localhost:4311/api/health',
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'npx vite --port 5174 --strictPort --bypass-lock',
      cwd: 'client',
      url: 'http://localhost:5174',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
