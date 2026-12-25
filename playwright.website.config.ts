import { defineConfig, devices } from '@playwright/test';

// Tests for the website: the ones it shares with the desktop app, and a few of its own.
const port = 4173;
const isGitHub = Boolean(process.env.CI);

// CHROME_PATH uses a browser that's here already, instead of Playwright's own.
export default defineConfig<object, { isWebsite: boolean }>({
  testDir: 'tests',
  testMatch: /(app|website)\/.*\.spec\.ts/,
  outputDir: 'test-results/website',
  timeout: isGitHub ? 90_000 : 30_000,
  expect: { timeout: isGitHub ? 15_000 : 5000 },
  reporter: 'list',
  fullyParallel: true,
  workers: isGitHub ? 2 : 4,
  use: { isWebsite: true, baseURL: `http://localhost:${port}` },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], launchOptions: { executablePath: process.env.CHROME_PATH } } },
    // The engine inside Safari. GitHub runs this one, because it needs its own download.
    { name: 'safari', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `npx vite preview --config vite.website.config.mts --port ${port} --strictPort`,
    port,
    reuseExistingServer: !isGitHub,
  },
});
