import { defineConfig } from '@playwright/test';

// Tests for the desktop app. The ones in tests/app run on the website as well, with
// playwright.website.config.ts.

// Dragging and pointing need the window in front, so another one opening can interrupt them.
// These files wait until the others have finished, then run one at a time.
const dragging = /(panels|board|topbar|markers|outline|stickies|whole-film)\.spec\.ts/;

// GitHub's computers are shared, and can stop for several seconds while they save a file.
const isGitHub = Boolean(process.env.CI);
// By the time a version's published, its tests have all passed first go. One hiccup on a busy computer
// gets a second try then, so it can't hold up the downloads.
const retries = process.env.GITHUB_REF_TYPE === 'tag' ? 1 : 0;

export default defineConfig({
  testDir: 'tests',
  testMatch: /(app|desktop)\/.*\.spec\.ts/,
  outputDir: 'test-results/details',
  timeout: isGitHub ? 90_000 : 30_000,
  // After a save that took a while, the film's own file isn't written again for up to 20 seconds.
  expect: { timeout: isGitHub ? 30_000 : 5000 },
  retries,
  // Says how long each one took.
  reporter: 'list',
  workers: isGitHub ? 2 : 4,
  projects: [
    { name: 'app', testIgnore: dragging, fullyParallel: true },
    { name: 'dragging', testMatch: dragging, dependencies: ['app'], workers: 1 },
    // Puts the finished download in over the installed app, so nothing else can be using it.
    { name: 'installing', testMatch: /installing\/.*\.spec\.ts/, dependencies: ['dragging'], workers: 1 },
  ],
});
