import { defineConfig } from '@playwright/test';

// Dragging uses the computer's one real pointer, so another window opening can interrupt it.
// These files wait until the others have finished, then run one at a time.
const dragging = /(panels|board)\.spec\.ts/;

export default defineConfig({
  testDir: 'tests/app',
  outputDir: 'test-results/details',
  timeout: 30_000,
  workers: process.env.CI ? 2 : 4,
  projects: [
    { name: 'app', testIgnore: dragging, fullyParallel: true },
    { name: 'dragging', testMatch: dragging, dependencies: ['app'], workers: 1 },
  ],
});
