import { defineConfig } from '@playwright/test';

// Tests for the desktop app. The ones in tests/app run on the website as well, with
// playwright.website.config.ts.

// Dragging and pointing need the window in front, so another one opening can interrupt them.
// These files wait until the others have finished, then run one at a time.
const dragging = /(panels|board|topbar|markers|outline|stickies)\.spec\.ts/;

export default defineConfig({
  testDir: 'tests',
  testMatch: /(app|desktop)\/.*\.spec\.ts/,
  outputDir: 'test-results/details',
  timeout: 30_000,
  workers: process.env.CI ? 2 : 4,
  projects: [
    { name: 'app', testIgnore: dragging, fullyParallel: true },
    { name: 'dragging', testMatch: dragging, dependencies: ['app'], workers: 1 },
  ],
});
