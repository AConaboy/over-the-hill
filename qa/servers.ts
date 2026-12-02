// The suite's servers: a dev server per lane (lanes.ts) and the production
// build on 4399. Playwright's own webServer option starts servers one after
// another, about two minutes for these four; here they all start at once.
//
// A server already answering on its port is reused, and left running at
// the end; the ones started here are stopped. Their output goes to
// qa/server-logs/ (only the last lines are printed, on a failure).
// Never add --host: dev admin has no login.
import { spawn, type ChildProcess } from "node:child_process";
import { createWriteStream, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BUILD, LANES } from "./lanes";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LOGS = `${ROOT}qa/server-logs/`;
const READY_WITHIN_MS = 240_000;

interface Server {
  name: string;
  port: number;
  command: string;
  env?: Record<string, string>;
}

const SERVERS: Server[] = [
  ...Object.values(LANES).map((lane) => ({
    name: `dev-${lane.name}`,
    port: lane.port,
    command: `npx astro dev --port ${lane.port} --ignore-lock`,
    // its own Vite cache, so it can't trip over yours (4321) or another lane's
    env: { QA_VITE_CACHE: `node_modules/.vite-qa-${lane.name}`, QA_STATE: lane.state },
  })),
  // `npx astro preview stop` (or stopping whatever is on 4399) to test a fresh build
  {
    name: BUILD.name,
    port: BUILD.port,
    command: `npx astro build && npx astro preview --port ${BUILD.port} --ignore-lock`,
    env: { QA_STATE: BUILD.state },
  },
];

/** A plain file, not a page: the servers come up while the databases are
 * still being made. */
async function answers(port: number): Promise<boolean> {
  try {
    return (await fetch(`http://localhost:${port}/favicon.ico`)).ok;
  } catch {
    return false;
  }
}

async function start(server: Server): Promise<ChildProcess | null> {
  if (await answers(server.port)) return null;
  mkdirSync(LOGS, { recursive: true });
  const logPath = `${LOGS}${server.name}.log`;
  const log = createWriteStream(logPath);
  // its own process group, so stopping it stops the servers it starts too
  const child = spawn(server.command, { cwd: ROOT, shell: true, detached: true, env: { ...process.env, ...server.env } });
  child.stdout?.pipe(log);
  child.stderr?.pipe(log);
  const deadline = Date.now() + READY_WITHIN_MS;
  while (!(await answers(server.port))) {
    if (child.exitCode !== null || Date.now() > deadline) {
      stop(child);
      const tail = readFileSync(logPath, "utf8").trim().split("\n").slice(-20).join("\n");
      throw new Error(`The ${server.name} server (port ${server.port}) didn't start. Its last lines (${logPath}):\n${tail}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return child;
}

function stop(child: ChildProcess): void {
  try {
    if (child.pid) process.kill(-child.pid, "SIGTERM");
  } catch {
    // already gone
  }
}

/** Starts every server not already running, all at once; returns a
 * function that stops the ones it started. */
export async function startServers(): Promise<() => void> {
  const results = await Promise.allSettled(SERVERS.map(start));
  const started = results.flatMap((result) => (result.status === "fulfilled" && result.value ? [result.value] : []));
  const stopAll = () => started.forEach(stop);
  const failed = results.find((result) => result.status === "rejected");
  if (failed) {
    stopAll();
    throw failed.reason;
  }
  return stopAll;
}
