import { defineConfig, devices } from '@playwright/test';
import { website, websiteWithGoogle } from './tests/helpers/addresses';

// Tests for the website: the ones it shares with the desktop app, and a few of its own.
const isGitHub = Boolean(process.env.CI);
// The same as in playwright.config.ts.
const retries = process.env.GITHUB_REF_TYPE === 'tag' ? 1 : 0;
const serve = ({ port }: typeof website, more = '') => ({
  command: `npx vite preview --config vite.website.config.mts --port ${port} --strictPort ${more}`,
  port,
  reuseExistingServer: !isGitHub,
});

// CHROME_PATH uses a browser that's here already, instead of Playwright's own.
export default defineConfig<object, { isWebsite: boolean }>({
  testDir: 'tests',
  testMatch: /(app|website)\/.*\.spec\.ts/,
  outputDir: 'test-results/website',
  timeout: isGitHub ? 90_000 : 30_000,
  expect: { timeout: isGitHub ? 15_000 : 5000 },
  retries,
  reporter: 'list',
  fullyParallel: true,
  workers: isGitHub ? 2 : 4,
  use: { isWebsite: true, baseURL: website.address },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], launchOptions: { executablePath: process.env.CHROME_PATH } } },
    // The engine inside Safari. GitHub runs this one, because it needs its own download.
    { name: 'safari', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: [serve(website), serve(websiteWithGoogle, '--mode tests')],
});
