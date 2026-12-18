import { defineConfig, devices } from '@playwright/test';
import { hasLivekit, livekitEnv } from './scripts/livekit.mjs';

// Real calls against the local LiveKit test server, if it's in .tools/livekit (otherwise call specs are skipped).
const calls = hasLivekit() ? livekitEnv(4320) : null;

// Built app served by Express + in-memory MongoDB with sample people (port 4310),
// an empty server for first-Founder setup (4311), and Vite dev for the design preview (5174).
/** A made-up camera and microphone (moving picture, beeps), and no permission questions. */
const FAKE_MEDIA = {
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--auto-accept-this-tab-capture',
    '--autoplay-policy=no-user-gesture-required',
  ],
};

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [['list']],
  use: {
    launchOptions: FAKE_MEDIA,
    baseURL: 'http://localhost:4310',
    trace: 'retain-on-failure',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1024 } } },
  ],
  webServer: [
    ...(calls
      ? [
          {
            command:
              'node scripts/livekit.mjs --port 4320 --webhook http://127.0.0.1:4310/api/livekit/webhook',
            url: 'http://127.0.0.1:4320',
            env: calls,
            reuseExistingServer: false,
            timeout: 30_000,
          },
        ]
      : []),
    {
      command: 'node server/src/dev/memory-server.ts --port 4310 --origin http://localhost:4310 --e2e',
      ...(calls ? { env: calls } : {}),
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
