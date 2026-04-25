import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  use: {
    baseURL: "http://localhost:3001",
    headless: true,
    viewport: { width: 390, height: 844 },
    contextOptions: { reducedMotion: "reduce" },
  },
  webServer: {
    command: "pnpm dotenv -e .env.test -- next dev --port 3001",
    port: 3001,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { NODE_ENV: "test" },
  },
  reporter: "list",
});
