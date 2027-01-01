import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
// Not Vite's default 5173, so a dev server left open is never tested by mistake.
const port = Number(process.env.E2E_PORT ?? 5273);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: '.',
  outputDir: path.join(repoRoot, 'test-results'),
  // GitHub runners have no GPU and are slower than a dev machine.
  timeout: process.env.CI ? 60_000 : 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL,
    viewport: { width: 1400, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1400, height: 900 },
        // CI machines have no GPU, and both views need WebGL.
        launchOptions: { args: ['--enable-unsafe-swiftshader'] },
      },
    },
  ],
  webServer: {
    // Vite otherwise refuses to start while `npm run dev` is open in this checkout.
    command: `npx vite --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`,
    cwd: repoRoot,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      // Keep a developer's MCP workspace file from being pushed into the page.
      CLICKETY_TRACKS_DATA_DIR: path.join(repoRoot, 'node_modules/.cache/e2e-data'),
      // Two servers must not share one dependency cache.
      CLICKETY_TRACKS_VITE_CACHE_DIR: path.join(
        repoRoot,
        `node_modules/.cache/e2e-vite-${port}`,
      ),
    },
  },
});
