import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/app',
  outputDir: 'test-results/details',
  fullyParallel: true,
  timeout: 30_000,
  workers: process.env.CI ? 2 : 4,
});
