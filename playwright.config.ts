import { defineConfig, devices } from "@playwright/test";

const port = 3100;
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  timeout: 15_000,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "retain-on-failure", actionTimeout: 5000 },
  projects: [
    { name: "small phone", use: { ...devices["Pixel 7"], viewport: { width: 320, height: 600 } } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 780 } } },
    { name: "computer", use: { ...devices["Desktop Chrome"] } },
  ],
  // Uses the sample shop, so run db:migrate, db:seed and build first.
  webServer: { command: `export NODE_ENV=production PORT=${port} HOST=127.0.0.1 APP_URL=http://127.0.0.1:${port}; node --env-file=.env server/worker/main.ts & exec node --env-file=.env node_modules/@react-router/serve/dist/cli.js ./build/server/index.js`, url: `http://127.0.0.1:${port}/healthz`, reuseExistingServer: false },
});
