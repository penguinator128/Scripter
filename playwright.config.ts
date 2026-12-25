import { defineConfig } from '@playwright/test';

// Tests for the desktop app. The ones in tests/app run on the website as well, with
// playwright.website.config.ts.

// Dragging and pointing need the window in front, so another one opening can interrupt them.
// These files wait until the others have finished, then run one at a time.
const dragging = /(panels|board|topbar|markers|outline|stickies)\.spec\.ts/;

// GitHub's computers are shared, and can stop for several seconds while they save a file.
const isGitHub = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'tests',
  testMatch: /(app|desktop)\/.*\.spec\.ts/,
  outputDir: 'test-results/details',
  timeout: isGitHub ? 90_000 : 30_000,
  expect: { timeout: isGitHub ? 15_000 : 5000 },
  // Says how long each one took.
  reporter: 'list',
  workers: isGitHub ? 2 : 4,
  projects: [
    { name: 'app', testIgnore: dragging, fullyParallel: true },
    { name: 'dragging', testMatch: dragging, dependencies: ['app'], workers: 1 },
  ],
});
