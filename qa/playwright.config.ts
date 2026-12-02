import { defineConfig, devices } from "@playwright/test";
import { LANES, type Lane } from "./lanes";

// The automated QA suite (Part A of the QA plan): real browsers against the
// local site, with QA guests seeded into local databases. Run with
// `npm run qa` (everything) or `npm run qa:browser` (just these).
//
// Three lanes run side by side (lanes.ts), each with a dev server of its own
// (ports 4322–4324, not your usual 4321) and its own database. Admin needs
// no login on the dev servers. There's also a production build (4399) for
// the Content Security Policy, which only the built site sends. The global
// setup starts them all at once (servers.ts).
//
// Lane a: the read-only checks (accessibility, security headers) on the
// freshly seeded data, several at a time. Lanes b and c: the flows, which
// change data, one at a time (b: admin, import; c: guest, motion, report;
// each lane runs its files in that order). A test that changes data
// belongs in a flows file, not in a11y.spec.ts or csp.spec.ts.
const lane = (l: Lane) => ({ metadata: { lane: l }, use: { baseURL: `http://localhost:${l.port}` } });

export default defineConfig({
  testDir: "./tests",
  // the total; each project sets its own limit
  workers: 6,
  retries: 0,
  timeout: 60_000,
  outputDir: "./test-results",
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalSetup: "./global-setup.ts",
  use: {
    ...devices["Desktop Chrome"],
    // A trace doubles the time a page check takes, so it's off: rerun a
    // failing test with `--trace on` to get one (see qa/README.md).
    trace: "off",
    screenshot: "only-on-failure",
  },
  // The longest one-at-a-time lanes are listed first, so they start
  // straight away; the read-only checks share the other workers.
  projects: [
    { name: "flows-b", testMatch: /(admin|import)\.spec\.ts/, workers: 1, ...lane(LANES.b) },
    { name: "flows-c", testMatch: /(guest|motion|report)\.spec\.ts/, workers: 1, ...lane(LANES.c) },
    { name: "pages", testMatch: /a11y\.spec\.ts/, fullyParallel: true, workers: 4, ...lane(LANES.a) },
    { name: "csp", testMatch: /csp\.spec\.ts/, fullyParallel: true, workers: 4, ...lane(LANES.a) },
  ],
});
