import { defineConfig, devices } from "@playwright/test";

// The automated QA suite (Part A of the QA plan): real browsers against the
// local site, with QA guests seeded into the local database. Run with
// `npm run qa` (everything) or `npm run qa:browser` (just these).
//
// Two servers of its own: a dev server (4322, not your usual 4321, with
// its own Vite cache so it can't trip over yours) for the flows, where
// admin needs no login; and a production build (4399) for the Content
// Security Policy, which only the built site sends. If one's already
// running on its port it's reused: stop it first (`npx astro preview stop`)
// to test a fresh build. Never add --host: dev admin has no login.
export default defineConfig({
  testDir: "./tests",
  // The read-only checks (accessibility, and the security headers on the
  // built site) run first, several at a time, against the freshly seeded
  // data; then the flows, which change the shared local database, one at a
  // time. ("workers" is the total; each project sets its own limit.)
  workers: 4,
  retries: 0,
  timeout: 60_000,
  outputDir: "./test-results",
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalSetup: "./global-setup.ts",
  globalTeardown: "./global-teardown.ts",
  use: {
    baseURL: "http://localhost:4322",
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure",
  },
  projects: [
    { name: "pages", testMatch: /a11y\.spec\.ts/, fullyParallel: true, workers: 4 },
    { name: "csp", testMatch: /csp\.spec\.ts/, fullyParallel: true, workers: 4 },
    { name: "flows", testIgnore: /(a11y|csp)\.spec\.ts/, workers: 1, dependencies: ["pages", "csp"] },
  ],
  webServer: [
    {
      command: "npx astro dev --port 4322 --ignore-lock",
      url: "http://localhost:4322/",
      env: { QA_VITE_CACHE: "node_modules/.vite-qa" },
      reuseExistingServer: true,
      timeout: 120_000,
      cwd: "..",
    },
    {
      command: "npx astro build && npx astro preview --port 4399 --ignore-lock",
      url: "http://localhost:4399/",
      reuseExistingServer: true,
      timeout: 240_000,
      cwd: "..",
    },
  ],
});
