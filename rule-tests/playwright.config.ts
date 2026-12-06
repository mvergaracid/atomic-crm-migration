import { defineConfig, devices } from "@playwright/test";

/**
 * Characterization tests for the rules in archaeology/rules.json.
 *
 *   db          Supabase REST/RPC level, no browser. Stack-agnostic: it only needs
 *               the Supabase URL and keys, so it judges any front end unchanged.
 *   ui-desktop  Browser tests, desktop viewport.
 *   ui-mobile   Browser tests, mobile viewport (Pixel 5).
 *
 * Environment: BASE_URL (app under test), APP_ADAPTER (react | angular),
 * SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
 */
const ci = process.env.CI ? { channel: "chromium-headless-shell" } : {};

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  // The local Supabase auth service intermittently answers "request timed out" under
  // sequential user creation and sign-in; one retry absorbs that without hiding real failures
  // (a rule that fails twice is reported as failed).
  retries: 1,
  // Hard per-test bound so nothing can hang for minutes (the Playwright default is 30 s,
  // which is tight for a login plus a form on a busy dev machine).
  timeout: 60_000,
  // Results go outside the repository: the Vite dev server watches the project
  // folder and reloads the page under test whenever a file appears in it.
  reporter: [["list"], ["json", { outputFile: "/tmp/rule-tests-results/last-run.json" }]],
  outputDir: "/tmp/rule-tests-results/artifacts",
  globalTimeout: 20 * 60 * 1000,
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:5173",
    actionTimeout: 7000,
    timezoneId: "UTC",
    locale: "en-US",
  },
  projects: [
    { name: "db", testDir: "./db" },
    {
      name: "ui-desktop",
      testDir: "./ui",
      use: { ...devices["Desktop Chrome"], ...ci },
    },
    {
      name: "ui-mobile",
      testDir: "./ui",
      use: { ...devices["Pixel 5"], ...ci },
    },
  ],
});
