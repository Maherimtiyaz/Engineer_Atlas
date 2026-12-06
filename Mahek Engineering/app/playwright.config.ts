import { defineConfig, devices } from '@playwright/test';

// The browser tests run against the static build (vite preview, port 4173). When LAB_E2E_DATABASE_URL points
// at an empty PostgreSQL database, the Lab server also starts (port 4174), serving the same build with its API
// and a scripted test model, and e2e/server.spec.ts runs against it.
const serverDb = process.env.LAB_E2E_DATABASE_URL;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  // Reduced motion: animations finish at once, so accessibility checks (colour contrast) never measure a card
  // half-way through fading in. It also exercises the reduced-motion styles every learner can ask for.
  use: { baseURL: 'http://localhost:4173', trace: 'off', reducedMotion: 'reduce' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run preview',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
    },
    ...(serverDb ? [{
      command: 'cd ../server && uv run labserver migrate && uv run labserver serve --port 4174',
      url: 'http://localhost:4174/api/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        LAB_ENV: 'test',
        LAB_DATABASE_URL: serverDb,
        LAB_PUBLIC_URL: 'http://localhost:4174',
        LAB_STATIC_DIR: '../app/dist',
        LAB_TUTOR_PROVIDER: 'fake',
        LAB_TURNS_PER_MINUTE: '1000',
      },
    }] : []),
  ],
});
