import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/app',
  outputDir: 'test-results/details',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
});
