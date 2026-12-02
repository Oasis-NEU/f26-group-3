import { defineConfig } from "@playwright/test";

// Runs the real frontend and backend against a fake Supabase backed by a local
// Postgres with the real matching migrations. Needs `psql` and a running
// local Postgres (createdb permission). Run with: npm run test:e2e
const backendEnv = {
  SUPABASE_URL: "http://localhost:54331",
  SUPABASE_SECRET_KEY: "x",
  SUPABASE_PUBLISHABLE_KEY: "x",
  MATCH_DROP_SECRET: "e2e-secret",
  PORT: "5055",
  FRONTEND_ORIGIN: "http://localhost:3100",
};

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  workers: 1, // the tests share one database
  timeout: 60_000,
  expect: { timeout: 15_000 }, // dev-server pages can be slow the first time
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  webServer: [
    { command: "node e2e/fake-supabase.mjs", port: 54331, env: { E2E_DB: "sq_e2e_ui", FAKE_PORT: "54331" } },
    { command: "node index.js", cwd: "../backend", port: 5055, env: backendEnv },
    {
      command: "npx next dev -p 3100",
      port: 3100,
      timeout: 120_000,
      env: { NEXT_PUBLIC_DEMO_MODE: "false", NEXT_PUBLIC_API_URL: "http://localhost:5055", NEXT_DIST_DIR: ".next-e2e" },
    },
  ],
});
