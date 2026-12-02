// The browser tests run in lanes, side by side. Each lane has its own dev
// server and its own local database, so the flows in one lane can change
// data without upsetting another's. The production build (4399, for the
// Content Security Policy) has a database of its own too. They're all the
// QA suite's own: your usual local database (.wrangler/state, the one
// `astro dev` uses) is never touched.
//
// Which test files run in which lane is set in playwright.config.ts; keep
// the lanes about the same length (the run takes as long as the slowest).
export interface Lane {
  name: string;
  port: number;
  /** The local state directory (wrangler's --persist-to), from the repo root. */
  state: string;
}

export const LANES = {
  a: { name: "a", port: 4322, state: ".wrangler/qa-a" },
  b: { name: "b", port: 4323, state: ".wrangler/qa-b" },
  c: { name: "c", port: 4324, state: ".wrangler/qa-c" },
} satisfies Record<string, Lane>;

/** The production build, which the CSP checks open directly. */
export const BUILD: Lane = { name: "build", port: 4399, state: ".wrangler/qa-build" };

/** Every database the global setup prepares. */
export const DATABASES: Lane[] = [...Object.values(LANES), BUILD];
