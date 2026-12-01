// The local database (the same one `astro dev` and `astro preview` use).
// Only ever the local one: never point this at a remote database.
//
// Queries go straight to its SQLite file with Node's built-in SQLite, not
// through `wrangler d1 execute`: that starts a new wrangler (and local
// runtime) for every query, 2–15 seconds each, and two at once could fail
// with "database is locked". The site keeps the file open in WAL mode, so
// both can use it at the same time. Migrations still go through wrangler,
// once, in the global setup.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const D1_DIR = `${ROOT}.wrangler/state/v3/d1/miniflare-D1DatabaseObject/`;

function wrangler(args: string[]): string {
  return execFileSync("npx", ["wrangler", "d1", ...args], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

let db: DatabaseSync | undefined;

/** The local D1 file: the one with the app's tables (there can be stale
 * ones for databases no longer in wrangler.jsonc), the newest if several. */
function localDatabase(): DatabaseSync {
  if (db) return db;
  const candidates = readdirSync(D1_DIR)
    .filter((name) => name.endsWith(".sqlite") && name !== "metadata.sqlite")
    .map((name) => D1_DIR + name)
    .filter((path) => {
      const probe = new DatabaseSync(path, { readOnly: true });
      try {
        return probe.prepare("select count(*) as n from sqlite_master where name in ('guests', 'd1_migrations')").get()?.n === 2;
      } finally {
        probe.close();
      }
    })
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (!candidates.length) throw new Error(`No local database with the app's tables in ${D1_DIR}: run the migrations first`);
  db = new DatabaseSync(candidates[0]);
  // wait for the site's writes rather than failing with "database is locked"
  db.exec("pragma busy_timeout = 10000");
  return db;
}

/** Runs one SQL statement on the local database and returns its rows. */
export function sql<T = Record<string, unknown>>(query: string): T[] {
  return localDatabase().prepare(query).all().map((row) => ({ ...row }) as T);
}

export function sqlFile(path: string): void {
  localDatabase().exec(readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8"));
}

export function migrate(): void {
  wrangler(["migrations", "apply", "over-the-hill", "--local"]);
}

/** Removes everything the suite made: QA guests (their inviters, payments
 * and history go with them) and the to-fix items from the test sheet. */
export function cleanUp(): void {
  sqlFile("./cleanup.sql");
}
