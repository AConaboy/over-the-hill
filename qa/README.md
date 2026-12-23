# QA suite

Part A of the QA plan: the checks that run automatically. Part B (the
team's manual tests) is in the shared QA plan doc.

| Command | What it runs | When |
| --- | --- | --- |
| `npm run qa` | Unit tests, then the type check and every browser test below, side by side | Before every staging deploy, and before production |
| `npm run qa:browser` | Just the browser tests | While working on something |
| `npm run qa:staging` | Staging answers, stays locked, and admin works signed in | After each staging deploy |
| `QA_SITE=https://overthehill.live npm run qa:staging` | The same against production (no signed-in checks) | After a production deploy |

## What the browser tests cover

| File | Plan | Covers |
| --- | --- | --- |
| `tests/csp.spec.ts` | A4 | The strict Content Security Policy blocks nothing of ours, on every public page (production build, phone and laptop) and every admin page |
| `tests/guest.spec.ts` | A5 | Opening an invite (RSVP-by date from their link, Paying text before the form), replying yes and no, days with dates, lift share and glamping fields, editing, calendar file, expired and made-up links, find-my-link, plus ones (inviting, copying their link, a place freed by a no or a withdrawal, the note before paying) |
| `tests/admin.spec.ts` | A6 | Search and every filter, headline numbers, status badges (not opened, opened, expired), Copy message, Copy link, the Sent tick box, add, edit and history, regenerate, the Payments page's stage guide and payment-due emails, editing, previewing and test-sending emails, the email log (overview, Failed filter, the Guests page note) and the day-long guard on resending payment-due emails, phone layout, the plus ones settings and a host's own number for one guest, payment follow-ups (counts, filters, marking, the CSV column) |
| `tests/import.spec.ts` | A7 | Importing a made-up sheet a phase at a time, re-importing, and every to-fix action |
| `tests/report.spec.ts` | A8 | Report, CSV (formula guard), the check-in PDF, checking in by search and by ticket |
| `tests/motion.spec.ts` | A9 | Butterfly, reduced motion, the payment celebration, labels and headings |
| `tests/a11y.spec.ts` | A12 | WCAG 2.2 AA with axe on every guest and admin page (phone and laptop), the skip link, Pause animations, reflow at 320px. The manual accessibility tests are B8 in the QA plan doc |

## How it works

- `npm run qa` runs the unit tests first, then the type check and the
  browser tests side by side (`qa/all.mjs`). About four minutes in all.
- The browser tests run in three **lanes** at once (`qa/lanes.ts`), each
  with its own dev server and its own local database, so one lane's flows
  can't upset another's:
  - **a** (port 4322): the read-only checks, accessibility and the Content
    Security Policy, several at a time, on the freshly seeded data
  - **b** (4323): `admin`, then `import`, one test at a time
  - **c** (4324): `guest`, `motion`, then `report`, one test at a time

  A test that changes data belongs in a flows file, not in `a11y.spec.ts`
  or `csp.spec.ts`. Keep lanes b and c about the same length: the run takes
  as long as the slowest lane.
- There's also a production build on 4399, with a database of its own, for
  the Content Security Policy (only the built site sends it).
- The global setup starts all four servers at once (`qa/servers.ts`; their
  output goes to `qa/server-logs/`) and stops them at the end. A server
  already running on its port is reused and left running; to test a fresh
  build, stop whatever is on 4399 first.
- The dev servers leave out Astro's dev toolbar and the Workers debugger
  (`QA_STATE` in `astro.config.mjs`).
- Every database is the suite's own, under `.wrangler/qa-*`: your usual
  local database (`.wrangler/state`) is never touched. Each run applies
  any new migrations (through wrangler, only when there are some), clears
  the last run's QA data and seeds QA guests (ids start `qa-`, names contain
  `Qatest`). What a run leaves stays until the next run, for a look after
  a failure.
- Tests read and change their lane's database directly through Node's
  built-in SQLite (`qa/db.ts`), which takes milliseconds.
- Emails go to `delivered@resend.dev`, Resend's test address: accepted,
  never delivered.
- A failure leaves a screenshot in `qa/test-results/`. Traces are off,
  because recording one doubles the time each page check takes. To get one,
  rerun the failing test with a trace:
  `npm run qa:browser -- --trace on -g "<test name>"`, then
  `npx playwright show-trace qa/test-results/<test>/trace.zip`.
- Stripe's checkout can't be driven from here: payments by card are in the
  team's manual tests (Part B, P-01 to P-06).
- There are no Stripe keys locally, so the RSVP page is always at the
  "nothing to pay yet" stage here. The deposit and full-price stages (what
  the Paying text says, going straight to pay on yes) are covered by unit
  tests of `nextPayment` and the emails, and checked by hand on staging.
