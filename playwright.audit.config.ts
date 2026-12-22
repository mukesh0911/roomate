import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  globalSetup: './tests/audit/global-setup.ts',
  testDir: './tests/audit/specs',
  testMatch: /.*\.audit\.spec\.ts$/,
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'e2e-artifacts/playwright-report', open: 'never' }],
    ['json', { outputFile: 'e2e-artifacts/playwright-results.json' }],
    ['./tests/audit/helpers/artifactReporter.ts'],
  ],
  outputDir: 'e2e-artifacts/traces',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: 'desktop-audit',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        isMobile: false,
        hasTouch: false,
      },
    },
    {
      name: 'mobile-audit',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
  ],
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --mode test --host 127.0.0.1 --port 4173 --strictPort',
    cwd: './app',
    env: {
      VITE_FIREBASE_AUTH_EMULATOR_PORT: '19099',
      VITE_FIRESTORE_EMULATOR_PORT: '18080',
      VITE_FIREBASE_STORAGE_EMULATOR_PORT: '19199',
      VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT: '15001',
      VITE_USE_FIREBASE_EMULATORS: 'true',
      VITE_ACCOUNT_EXPORT_ENABLED: 'true',
      VITE_BROADCASTS_ENABLED: 'true',
    },
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
