// The QA suite's own local databases (lanes.ts). Only ever local ones:
// never point this at a remote database.
//
// Queries go straight to its SQLite file with Node's built-in SQLite, not
// through `wrangler d1 execute`: that starts a new wrangler (and local
// runtime) for every query, 2–15 seconds each, and two at once could fail
// with "database is locked". The site keeps the file open in WAL mode, so
// both can use it at the same time. Migrations still go through wrangler,
// in the global setup, and only when one hasn't been applied yet.
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { test } from "@playwright/test";
import { LANES, type Lane } from "./lanes";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MIGRATIONS = readdirSync(`${ROOT}migrations`).filter((name) => name.endsWith(".sql"));

const d1Dir = (lane: Lane) => `${ROOT}${lane.state}/v3/d1/miniflare-D1DatabaseObject/`;
const open = new Map<string, DatabaseSync>();

/** The lane of the test that's running (set on its project in
 * playwright.config.ts); outside a test, lane "a". */
function currentLane(): Lane {
  try {
    return (test.info().project.metadata.lane as Lane | undefined) ?? LANES.a;
  } catch {
    return LANES.a;
  }
}

/** A lane's local D1 file: the one with the app's tables (there can be stale
 * ones for databases no longer in wrangler.jsonc), the newest if several. */
function findDatabase(lane: Lane): string | undefined {
  const dir = d1Dir(lane);
  if (!existsSync(dir)) return undefined;
  return readdirSync(dir)
    .filter((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite")
    .map((name) => dir + name)
    .filter((path) => {
      const probe = new DatabaseSync(path, { readOnly: true });
      try {
        return probe.prepare("select count(*) as n from sqlite_master where name in ('guests', 'd1_migrations')").get()?.n === 2;
      } finally {
        probe.close();
      }
    })
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

function database(lane: Lane = currentLane()): DatabaseSync {
  const cached = open.get(lane.name);
  if (cached) return cached;
  const path = findDatabase(lane);
  if (!path) throw new Error(`No local database with the app's tables in ${d1Dir(lane)}: run the migrations first`);
  const db = new DatabaseSync(path);
  // wait for the site's writes rather than failing with "database is locked"
  db.exec("pragma busy_timeout = 10000");
  open.set(lane.name, db);
  return db;
}

/** Runs one SQL statement on the test's lane's database and returns its rows. */
export function sql<T = Record<string, unknown>>(query: string): T[] {
  return database().prepare(query).all().map((row) => ({ ...row }) as T);
}

export function sqlFile(path: string, lane?: Lane): void {
  database(lane).exec(readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8"));
}

/** Applies any migrations the lane's database doesn't have yet (wrangler
 * takes 10–15 seconds even with nothing to do, so it's skipped then). */
export async function migrate(lane: Lane): Promise<void> {
  const path = findDatabase(lane);
  if (path) {
    const probe = new DatabaseSync(path, { readOnly: true });
    try {
      const applied = new Set(probe.prepare("select name from d1_migrations").all().map((row) => row.name));
      if (MIGRATIONS.every((name) => applied.has(name))) return;
    } finally {
      probe.close();
    }
  }
  await promisify(execFile)("npx", ["wrangler", "d1", "migrations", "apply", "over-the-hill", "--local", "--persist-to", lane.state], { cwd: ROOT });
  open.get(lane.name)?.close();
  open.delete(lane.name);
}

/** Removes everything the suite made: QA guests (their inviters, payments
 * and history go with them) and the to-fix items from the test sheet. */
export function cleanUp(lane: Lane): void {
  sqlFile("./cleanup.sql", lane);
}
