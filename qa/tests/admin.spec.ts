import { expect, test, type Page } from "@playwright/test";
import { sql } from "../db";
import { expectNoSidewaysScroll, PHONE, watchForErrors } from "./helpers";

// A6: the hosts' guest list, invites and guest pages. (In dev, admin needs
// no login.) Searches for "Qatest" keep to the QA guests, whatever else is
// in the local database.
test.describe.configure({ mode: "serial" });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

// a previous failed run's test wording for the "deposit due" email
const CLEAR_TEST_WORDING = `delete from content_fields where page_slug = 'email:deposit-due'
  and exists (select 1 from content_fields where page_slug = 'email:deposit-due' and value like '%Qatest%')`;

const names = (page: Page) => page.locator(".admin-guest-name").allInnerTexts();
const row = (page: Page, name: string) => page.locator(".admin-guests tbody tr", { hasText: name });

test("search and filters, alone and together", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  await page.goto("/admin?q=Qatest");
  expect(await names(page)).toHaveLength(9);
  await page.goto("/admin?q=Qatest&kind=notSent");
  expect(await names(page)).toEqual(["QA Unsent Qatest"]);
  await page.goto("/admin?q=Qatest&phase=2");
  expect((await names(page)).sort()).toEqual(["QA Due Qatest", "QA Opened Qatest"]);
  await page.goto("/admin?q=Qatest&kind=unopened");
  expect((await names(page)).sort()).toEqual(["QA Expired Qatest", "QA Sent Qatest"]);
  await page.goto("/admin?q=Qatest&kind=waiting");
  expect(await names(page)).toEqual(["QA Opened Qatest"]);
  await page.goto("/admin?q=QATEST02");
  expect(await names(page)).toEqual(["QA Due Qatest"]);
  await page.goto("/admin?q=no-such-guest-at-all");
  await expect(page.getByText("No guests match.")).toBeVisible();
  checkErrors();
});

test("headline numbers open the list filtered to them", async ({ page }) => {
  await page.goto("/admin");
  const stat = page.locator(".admin-stat", { hasText: "Not sent yet" });
  const count = Number(await stat.locator(".admin-stat-count").innerText());
  await Promise.all([page.waitForNavigation(), stat.click()]);
  await expect(page.locator(".admin-stat.is-current")).toContainText("Not sent yet");
  await expect(page.locator(".admin-resultline")).toContainText(`${count} guest`);
});

test("status badges: not opened yet, opened with its date, expired", async ({ page }) => {
  await page.goto("/admin?q=Qatest");
  await expect(row(page, "QA Sent Qatest").locator(".admin-status")).toContainText("Not opened yet");
  await expect(row(page, "QA Opened Qatest").locator(".badge")).toHaveText(/^Opened \d+ \w+$/);
  await expect(row(page, "QA Expired Qatest").locator(".admin-status")).toContainText("Link expired");
  await expect(row(page, "QA Due Qatest").locator(".badge")).toHaveText("Payment due");
  await expect(row(page, "QA Cancelled Qatest").locator(".badge")).toHaveText("Cancelled");
});

test("Copy message copies the invite and ticks Sent, without reloading", async ({ page }) => {
  await page.goto("/admin?q=QA%20Unsent%20Qatest");
  let reloaded = false;
  page.on("framenavigated", () => (reloaded = true));
  const guest = row(page, "QA Unsent Qatest");
  await guest.getByRole("button", { name: "Copy message" }).click();
  await expect(guest.locator(".sent-toggle")).toHaveAttribute("aria-pressed", "true");
  await expect(guest.locator(".badge")).toHaveText(/^Sent /);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(/^Hi QA! You're invited to Over the Hill, 13–15 August 2027 at Out to Grass\. Here's your personal link to RSVP: http\S+\/rsvp\/qa-token-unsent$/);
  expect(reloaded).toBe(false);
  expect(sql("select 1 from guests where id = 'qa-unsent' and invite_sent_at is not null")).toHaveLength(1);
});

test("payment follow-ups: counts and filters, marking someone followed up, and the CSV column", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  sql("update guests set payment_followed_up_at = null where id = 'qa-due'");
  try {
    await page.goto("/admin?q=Qatest");
    const line = page.locator(".admin-followup-line");
    await expect(line).toContainText("Coming but not paid anything yet:");
    await line.getByRole("link", { name: /not followed up yet/ }).click();
    await expect(page).toHaveURL(/kind=notFollowedUp/);
    const before = await names(page);
    expect(before).toContain("QA Due Qatest");

    // marked followed up (the tick box's no-JavaScript form posts here too)
    const origin = new URL(page.url()).origin;
    const response = await page.request.post("/api/admin/guests/qa-due/followed-up", {
      form: { sent: "1", how: "copied" }, headers: { Origin: origin, Accept: "application/json" },
    });
    expect(await response.json()).toEqual({ ok: true, sent: true });
    await page.goto("/admin?q=Qatest&kind=followedUp");
    expect(await names(page)).toContain("QA Due Qatest");
    await page.goto("/admin?q=Qatest&kind=notFollowedUp");
    expect(await names(page)).not.toContain("QA Due Qatest");
    expect(sql("select 1 from guest_events where guest_id = 'qa-due' and action = 'payment_followup' and detail like '%copied the reminder%'")).toHaveLength(1);

    // the CSV says when
    const csv = await (await page.request.get("/api/admin/export.csv")).text();
    expect(csv.split("\n")[0]).toContain("Followed up about paying");
  } finally {
    sql("update guests set payment_followed_up_at = null where id = 'qa-due'");
    sql("delete from guest_events where guest_id = 'qa-due' and action = 'payment_followup'");
  }
  checkErrors();
});

test("the Sent tick box saves in place and the page doesn't jump", async ({ page }) => {
  await page.goto("/admin?q=QA%20Unsent%20Qatest");
  const toggle = row(page, "QA Unsent Qatest").locator(".sent-toggle");
  let reloaded = false;
  page.on("framenavigated", () => (reloaded = true));
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(reloaded).toBe(false);
  await expect.poll(() => sql("select 1 from guests where id = 'qa-unsent' and invite_sent_at is null").length).toBe(1);
  await page.reload();
  await expect(row(page, "QA Unsent Qatest").locator(".sent-toggle")).toHaveAttribute("aria-pressed", "false");
});

test("Copy link copies just their link and ticks Sent", async ({ page }) => {
  await page.goto("/admin?q=QA%20Unsent%20Qatest");
  const guest = row(page, "QA Unsent Qatest");
  await guest.getByRole("button", { name: "Copy link" }).click();
  await expect(guest.locator(".sent-toggle")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^http\S+\/rsvp\/qa-token-unsent$/);
});

test("adding a guest", async ({ page }) => {
  await page.goto("/admin/guests/new");
  await page.fill("#name", "QA Added Qatest");
  await page.fill("#inviterNames", "QA-Host-C");
  await Promise.all([page.waitForNavigation(), page.locator("form.rsvp-form button[type=submit]").click()]);
  await page.goto("/admin?q=QA%20Added%20Qatest");
  await expect(row(page, "QA Added Qatest")).toContainText("QA-Host-C");
});

test("editing a guest records it in their history, and shows when their link works until", async ({ page }) => {
  await page.goto("/admin/guests/qa-sent/edit");
  await expect(page.locator("#invite")).toContainText("Their link works until");
  await page.goto("/admin/guests/qa-due/edit");
  await expect(page.locator("#invite")).not.toContainText("works until");     // replied: never expires
  await page.selectOption("#invitePhase", "3");
  await page.selectOption("#arrivalDay", "sat");
  await Promise.all([page.waitForNavigation(), page.locator("form.rsvp-form").first().locator("button[type=submit]").click()]);
  await page.goto("/admin/guests/qa-due/edit");
  await expect(page.locator(".admin-history li").first()).toContainText(/Changed .*(arrival|phase)/);
  expect(sql<{ invite_phase: string; arrival_day: string }>("select invite_phase, arrival_day from guests where id = 'qa-due'")[0])
    .toEqual({ invite_phase: "3", arrival_day: "sat" });
});

test("plus ones: the defaults on Payments, and a host's own number for one guest", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  await page.goto("/admin/payments");
  const form = page.locator("form#plus-ones");
  await expect(page.locator("#plusOnesDefault")).toHaveValue("1");
  await expect(page.locator("#plusOneLevels")).toHaveValue("0");
  await page.fill("#plusOnesDefault", "2");
  await page.fill("#plusOneLevels", "1");
  await Promise.all([page.waitForNavigation(), form.getByRole("button", { name: "Save plus one settings" }).click()]);
  await expect(form).toContainText("Saved.");
  await expect(page.locator("#plusOnesDefault")).toHaveValue("2");
  expect(sql("select key, value from settings where key in ('plus_ones_default', 'plus_one_levels') order by key"))
    .toEqual([{ key: "plus_one_levels", value: "1" }, { key: "plus_ones_default", value: "2" }]);
  // back to the defaults, for the tests after this one
  await page.fill("#plusOnesDefault", "1");
  await page.fill("#plusOneLevels", "0");
  await Promise.all([page.waitForNavigation(), form.getByRole("button", { name: "Save plus one settings" }).click()]);

  // a free performer has paid nothing, so no plus ones, until a host gives them some
  await page.goto("/admin/guests/qa-performer/edit");
  await expect(page.locator("#plus-ones")).toContainText("Can't invite any plus ones right now.");
  await page.fill("#plusOnesAllowed", "2");
  await Promise.all([page.waitForNavigation(), page.locator("form.rsvp-form").first().locator("button[type=submit]").click()]);
  await page.goto("/admin/guests/qa-performer/edit");
  await expect(page.locator("#plusOnesAllowed")).toHaveValue("2");
  await expect(page.locator("#plus-ones")).toContainText("Can have 2; 2 left to invite.");
  await expect(page.locator(".admin-history li").first()).toContainText("Changed plus ones");
  // and their own page offers it
  await page.goto("/rsvp/qa-token-performer");
  await expect(page.locator("#plus-ones")).toContainText("You can invite 2 plus ones.");
  checkErrors();
});

test("a host can make a guest a test payer, and it shows in the list, their history and on Payments", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  const save = () => Promise.all([page.waitForNavigation(), page.locator("form.rsvp-form").first().locator("button[type=submit]").click()]);
  await page.goto("/admin/guests/qa-due/edit");
  await expect(page.getByLabel(/Test payer/)).not.toBeChecked();
  await page.getByLabel(/Test payer/).check();
  await save();
  expect(sql<{ test_payer: number }>("select test_payer from guests where id = 'qa-due'")[0].test_payer).toBe(1);
  await expect(row(page, "QA Due Qatest")).toContainText("Test payer");
  await page.goto("/admin/payments");
  await expect(page.getByText(/Test payers now: QA Due Qatest/)).toBeVisible();
  await page.goto("/admin/guests/qa-due/edit");
  await expect(page.locator(".admin-history li").first()).toContainText("Changed test payer");
  await page.getByLabel(/Test payer/).uncheck();
  await save();
  expect(sql<{ test_payer: number }>("select test_payer from guests where id = 'qa-due'")[0].test_payer).toBe(0);
  checkErrors();
});

test("regenerating a link stops the old one working", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/admin/guests/qa-no/edit");
  await Promise.all([page.waitForNavigation(), page.getByRole("button", { name: "Regenerate link" }).click()]);
  const token = sql<{ token: string }>("select token from guests where id = 'qa-no'")[0].token;
  expect(token).not.toBe("qa-token-no");
  await page.goto(`/rsvp/${token}`);
  await expect(page.getByRole("heading", { name: "You've told us you can't make it" })).toBeVisible();
  await page.goto("/rsvp/qa-token-no");
  await expect(page.getByRole("heading", { name: "This link isn't valid" })).toBeVisible();
});

test("the 'nothing paid yet' filter, and the payments page's stage guide and payment-due emails", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  // the QA guest who said yes but hasn't paid; the one who paid a deposit isn't listed
  await page.goto("/admin?q=Qatest&kind=nothingPaid");
  expect(await names(page)).toContain("QA Due Qatest");
  expect(await names(page)).not.toContain("QA Yes Qatest");
  await page.goto("/admin/payments");
  await expect(page.getByText("What each stage looks like:")).toBeVisible();
  // no Stripe locally, so nobody can pay anything: no button to email them
  await expect(page.getByRole("heading", { name: "Tell guests a payment is due" })).toBeVisible();
  await expect(page.getByText(/Nobody coming has anything to pay right now/)).toBeVisible();
  checkErrors();
});

test("emails: edit, preview unsaved changes, save, reset, and send a test", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  sql(CLEAR_TEST_WORDING);
  await page.goto("/admin/emails");
  await expect(page.getByRole("row", { name: /Your deposit is due/ })).toContainText("Default");
  await page.getByRole("link", { name: "Edit Your deposit is due" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Email: Your deposit is due");

  // the preview shows the saved (default) wording
  const preview = page.frameLocator("iframe[name=email-preview]");
  await expect(preview.getByText("Hi Sam Example,")).toBeVisible();
  await expect(preview.getByText(/We're now taking deposits\. Please pay/)).toBeVisible();

  // "Preview changes" shows the unsaved wording, with placeholders filled in
  await page.fill("#field-body", "Hello {first_name}, your {amount} deposit is due. Qatest wording.");
  await page.getByRole("button", { name: "Preview changes" }).click();
  await expect(preview.getByText(/Hello Sam, your £\d+(\.\d\d)? deposit is due\. Qatest wording\./)).toBeVisible();

  // save: the list says it's their own wording; reset puts it back
  await Promise.all([page.waitForNavigation(), page.getByRole("button", { name: "Save", exact: true }).click()]);
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(preview.getByText(/Qatest wording/)).toBeVisible();
  await page.goto("/admin/emails");
  await expect(page.getByRole("row", { name: /Your deposit is due/ })).toContainText("Your own");
  await page.goto("/admin/emails/deposit-due");
  page.once("dialog", (dialog) => dialog.accept());
  await Promise.all([page.waitForNavigation(), page.getByRole("button", { name: "Reset to the default wording" }).click()]);
  await expect(page.locator("#field-body")).toHaveValue(/We're now taking deposits/);

  // a test email (Resend's test address: accepted, never delivered). Whether
  // Resend accepts it depends on this machine's API key, so either outcome
  // must be said clearly on the page.
  await page.fill("#test-to", "delivered@resend.dev");
  await Promise.all([page.waitForNavigation(), page.getByRole("button", { name: "Send test email" }).click()]);
  await expect(
    page.getByRole("status").filter({ hasText: "Sent a test to delivered@resend.dev" })
      .or(page.getByRole("alert").filter({ hasText: "The test couldn't be sent" })),
  ).toBeVisible();
  // a mistyped address is caught before anything is sent (the browser
  // checks it too, so post it directly)
  const origin = new URL(page.url()).origin;
  const response = await page.request.post("/api/admin/emails/deposit-due/test", { form: { to: "sam@" }, headers: { Origin: origin }, maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers()["location"]).toContain("testerror=address");
  checkErrors();
});

test("emails waiting for Resend's daily limit show on Emails, and 'Try sending now' tries them", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  sql(`insert into email_queue (id, guest_id, to_address, subject, html, text, created_at)
       values ('qa-queued-1', 'qa-yes', 'delivered@resend.dev', 'QA queued Qatest', '<p>hi</p>', 'hi', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`);
  sql(`insert into email_log (id, guest_id, to_address, kind, subject, status, error, created_at, updated_at)
       values ('qa-queued-1', 'qa-yes', 'delivered@resend.dev', 'confirmation', 'QA queued Qatest', 'queued', 'daily_quota_exceeded',
               strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`);
  try {
    await page.goto("/admin/emails");
    await expect(page.getByRole("heading", { name: "1 email is waiting to send" })).toBeVisible();
    await expect(page.getByText(/next try at \d\d:07/)).toBeVisible();
    await expect(page.getByRole("link", { name: /^1 Waiting to send/ })).toBeVisible();
    // the Guests page says so too
    await page.goto("/admin?q=Qatest");
    await expect(page.getByRole("link", { name: /^1 email waiting/ })).toBeVisible();
    await page.goto("/admin/emails");
    await Promise.all([page.waitForNavigation(), page.getByRole("button", { name: "Try sending now" }).click()]);
    // the local Resend key isn't a real one: the try is recorded, the email kept
    await expect(page.getByText(/Sent 0 waiting emails/)).toBeVisible();
    const row = sql<{ attempts: number; last_error: string }>("select attempts, last_error from email_queue where id = 'qa-queued-1'")[0];
    expect(row.attempts).toBe(1);
    expect(row.last_error).toBeTruthy();
    // its log row keeps waiting, with what was said
    const logged = sql<{ status: string; error: string }>("select status, error from email_log where id = 'qa-queued-1'")[0];
    expect(logged.status).toBe("queued");
    expect(logged.error).toBe(row.last_error);
  } finally {
    sql("delete from email_queue where id = 'qa-queued-1'");
    sql("delete from email_log where id = 'qa-queued-1'");
  }
  checkErrors();
});

test("the email log: Emails shows what went and what failed, and Payments won't resend within a day without a tick", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  const at = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  sql(`insert into email_log (id, guest_id, to_address, kind, subject, status, error, created_at, updated_at, host) values
       ('qa-log-1', 'qa-due', 'delivered@resend.dev', 'payment-due', 'QA deposit due Qatest', 'sent', null, '${at}', '${at}', 'host@qa'),
       ('qa-log-2', 'qa-yes', 'delivered@resend.dev', 'payment-due', 'QA deposit due Qatest', 'sent', null, '${at}', '${at}', 'host@qa'),
       ('qa-log-3', 'qa-yes', 'bad@', 'confirmation', 'QA failed Qatest', 'failed', 'validation_error: bad address', '${at}', '${at}', null)`);
  try {
    await page.goto("/admin/emails");
    await expect(page.locator(".email-overview")).toContainText(/"Payment due" emails to everyone last sent 2 hours ago .* to 2 guests, by host@qa/);
    await page.getByRole("link", { name: /Failed in the last 7 days/ }).click();
    await expect(page.getByRole("heading", { name: /^Failed: latest/ })).toBeVisible();
    const failed = page.locator(".email-log tbody tr", { hasText: "QA failed Qatest" });
    await expect(failed).toContainText("validation_error: bad address");
    await expect(page.locator(".email-log tbody tr", { hasText: "QA deposit due Qatest" })).toHaveCount(0);

    await page.goto("/admin?q=Qatest");
    await expect(page.getByRole("link", { name: /\d+ failed$/ })).toBeVisible();

    await page.goto("/admin/payments");
    await expect(page.locator("#last-sent")).toContainText("Last sent 2 hours ago");
    await expect(page.locator("#last-sent")).toHaveClass(/is-recent/);
    // sending again within a day needs the tick (checked on the server too)
    const origin = new URL(page.url()).origin;
    const response = await page.request.post("/admin/payments", { form: { form: "notify" }, headers: { Origin: origin } });
    expect(await response.text()).toContain("Nothing sent:");
    expect(sql<{ n: number }>("select count(*) as n from email_log where kind = 'payment-due' and id not like 'qa-log-%'")[0].n).toBe(0);
  } finally {
    sql("delete from email_log where id like 'qa-log-%'");
  }
  checkErrors();
});

test("on a phone: the list is cards, nothing scrolls sideways, and the menu works", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/admin?q=Qatest");
  await expectNoSidewaysScroll(page);
  await page.locator(".menu-button").click();
  await expect(page.getByRole("link", { name: "Import" })).toBeVisible();
  await expect(page.locator("[aria-current=page]")).toHaveText("Guests");
});
