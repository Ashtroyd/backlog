import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// The account helpers talk to Supabase directly, so they need the same URL
// and key the app uses. They only run against a local Supabase: put its
// values in .env.test.local (CI sets them as env vars).
for (const file of [".env.test.local", ".env.local"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export default defineConfig({
  testDir: "./tests",
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  // Every account-backed test resets and reuses the same two accounts, so
  // they must run one at a time.
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure",
  },
  webServer: {
    // CI builds first (workflow step), then serves the production bundle;
    // locally the dev server is enough.
    command: process.env.CI
      ? "npm run start -- -p 3100"
      : "npm run dev -- --port 3100",
    url: "http://localhost:3100",
    timeout: 180_000,
    // Never reuse a server: one already running could be using live keys.
    reuseExistingServer: false,
  },
});
