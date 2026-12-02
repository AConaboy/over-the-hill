// `npm run qa`: the unit tests first (ten seconds, and the quickest to
// fail), then the type check and the browser tests side by side. The type
// check's output is held back and printed once it's done, so the two don't
// interleave. Fails if any of them does.
import { spawn } from "node:child_process";

function run(command, args, { quiet = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit" });
    let output = "";
    if (quiet) for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ code: code ?? 1, output }));
  });
}

const unit = await run("npx", ["vitest", "run"]);
if (unit.code !== 0) process.exit(unit.code);

const [check, browser] = await Promise.all([
  run("npx", ["astro", "check"], { quiet: true }),
  run("npx", ["playwright", "test", "-c", "qa/playwright.config.ts", ...process.argv.slice(2)]),
]);
console.log(`\n── Type check (astro check) ──\n${check.output.trim().split("\n").slice(-6).join("\n")}`);
if (check.code !== 0) console.log(check.output);

const failed = [check.code && "type check", browser.code && "browser tests"].filter(Boolean);
console.log(failed.length ? `\nQA failed: ${failed.join(" and ")}.` : "\nQA passed: unit tests, type check and browser tests.");
process.exit(failed.length ? 1 : 0);
