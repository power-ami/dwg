import { defineConfig, devices } from '@playwright/test';

/** A Chromium that is already on this machine, when Playwright's own is not installed. */
const executablePath = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: 'tests',
  // The size tests take minutes, so they run on their own.
  testMatch: process.env.SIZE ? 'size.spec.ts' : '*.spec.ts',
  testIgnore: process.env.SIZE ? [] : 'size.spec.ts',
  fullyParallel: true,
  workers: 2,
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173' },
  webServer: [
    { command: 'npx vite preview --config tests/vite.config.ts', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
    { command: 'npx vite preview', url: 'http://localhost:4174', reuseExistingServer: !process.env.CI },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { executablePath } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    ...(process.env.SIZE ? [{ name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } }] : []),
  ],
});
