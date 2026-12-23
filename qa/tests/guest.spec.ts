import { expect, test } from "@playwright/test";
import { sql } from "../db";
import { expectNoSidewaysScroll, PHONE, watchForErrors } from "./helpers";

// A5: a guest's journey, from their link to replying.
test.describe.configure({ mode: "serial" });

test("the calendar file is right, and fetching it doesn't count as opening the invite", async ({ request }) => {
  const response = await request.get("/rsvp/qa-token-sent/calendar.ics");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/calendar");
  const ics = await response.text();
  expect(ics).toContain("DTSTART;VALUE=DATE:20270813");
  expect(ics).toContain("DTEND;VALUE=DATE:20270816");
  expect(ics).toContain("LOCATION:Out to Grass\\, Woodend Farm\\, Cradley\\, WR13 5JW");
  expect(sql<{ status: string }>("select status from guests where id = 'qa-sent'")[0].status).toBe("invited");
});

test("opening the invite shows the poster and records that they opened it", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  await page.setViewportSize(PHONE);
  await page.goto("/rsvp/qa-token-sent");
  await expect(page.locator(".poster-illustration")).toBeVisible();
  await expect(page.getByText(/QA, you are invited to/i).first()).toBeVisible();
  // the deadline is the day their own link expires (seeded 30 days out)
  const expiry = sql<{ token_expires_at: string }>("select token_expires_at from guests where id = 'qa-sent'")[0].token_expires_at;
  const deadline = new Date(expiry).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
  await expect(page.getByRole("heading", { name: `Please RSVP by ${deadline}` })).toBeVisible();
  // what paying involves comes before the form
  const payingIsFirst = await page.evaluate(() => {
    const paying = [...document.querySelectorAll(".page-content h2")].find((h) => h.textContent === "Paying");
    const form = document.querySelector("#rsvp-form");
    return !!paying && !!form && !!(paying.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(payingIsFirst).toBe(true);
  // "RSVP now" goes to what to read first (the deadline), not straight to the form
  await page.getByRole("link", { name: "RSVP now ↓" }).click();
  await expect(page).toHaveURL(/#before-you-reply$/);
  await expect(page.locator("#before-you-reply")).toContainText("Please RSVP by");
  // no Stripe locally, so this is the "nothing to pay yet" stage
  await expect(page.getByText("There's nothing to pay yet: say you're coming and you're on the list.")).toBeVisible();
  await expectNoSidewaysScroll(page);
  expect(sql<{ status: string }>("select status from guests where id = 'qa-sent'")[0].status).toBe("viewed");
  expect(sql("select 1 from guest_events where guest_id = 'qa-sent' and action = 'opened'")).toHaveLength(1);
  checkErrors();
});

test("the RSVP form: days with dates, lift share fields, and replying yes", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  await page.goto("/rsvp/qa-token-sent?edit=1");
  await expect(page.locator("#arrivalDay option")).toHaveText([
    "Please select", "Friday 13 August", "Saturday 14 August", "Sunday 15 August", "Not sure yet",
  ]);

  await page.selectOption("#attendance", "yes");
  await page.selectOption("#arrivalDay", "fri");
  await page.selectOption("#departureDay", "sun");

  // "From where?" once a lift is chosen; "Spare seats" only when offering
  await expect(page.locator("#liftFrom")).toBeHidden();
  await page.selectOption("#lift", "need");
  await expect(page.locator("#liftFrom")).toBeVisible();
  await expect(page.locator("#liftSeats")).toBeHidden();
  await page.selectOption("#lift", "offer");
  await expect(page.locator("#liftSeats")).toBeVisible();
  await page.fill("#liftFrom", "Bath");
  await page.fill("#liftSeats", "2");

  // glamping pods: interest only, and the form says so
  await expect(page.locator("#glamping-note")).toContainText("doesn't reserve or guarantee you a pod");
  await page.selectOption("#glamping", "interested");

  await Promise.all([page.waitForNavigation(), page.locator("form.rsvp-form button[type=submit]").click()]);
  const answers = page.locator(".flower-list");
  await expect(answers).toContainText("Arrival day: Friday 13 August");
  await expect(answers).toContainText("Departure day: Sunday 15 August");
  await expect(answers).toContainText("Lift share: Can offer a lift from Bath (2 spare seats)");
  await expect(answers).toContainText("Glamping pod: Interested in a glamping pod (interest only, not a booking)");
  await expect(page.getByRole("heading", { name: /follow us/i })).toBeVisible();
  expect(sql<{ attendance: string }>("select attendance from guests where id = 'qa-sent'")[0].attendance).toBe("yes");
  checkErrors();
});

test("editing answers changes only what was changed", async ({ page }) => {
  await page.goto("/rsvp/qa-token-sent");
  await Promise.all([page.waitForNavigation(), page.getByRole("link", { name: "Edit your response" }).click()]);
  await page.selectOption("#departureDay", "sat");
  await Promise.all([page.waitForNavigation(), page.locator("form.rsvp-form button[type=submit]").click()]);
  await expect(page.locator(".flower-list")).toContainText("Departure day: Saturday 14 August");
  await expect(page.locator(".flower-list")).toContainText("Arrival day: Friday 13 August");
});

test("replying no", async ({ page }) => {
  await page.goto("/rsvp/qa-token-unsent?edit=1");
  await page.selectOption("#attendance", "no");
  await Promise.all([page.waitForNavigation(), page.locator("form.rsvp-form button[type=submit]").click()]);
  await expect(page.getByRole("heading", { name: "You've told us you can't make it" })).toBeVisible();
});

test("the privacy notice has its own page, linked from the form and the footer", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  await page.goto("/rsvp/qa-token-sent?edit=1");
  await expect(page.getByRole("heading", { name: "Data protection notice" })).toHaveCount(0);
  await Promise.all([page.waitForURL("**/privacy"), page.getByRole("link", { name: "How we use your information" }).click()]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your data");
  await expect(page.getByRole("heading", { name: "Data protection notice" })).toBeVisible();
  await expect(page.getByText(/Payments are taken by Stripe/)).toBeVisible();
  await page.goto("/location");
  await Promise.all([page.waitForURL("**/privacy"), page.locator(".site-footer").getByRole("link", { name: "Your data" }).click()]);
  checkErrors();
});

test("the About page is in the navigation, with the invitation, the questions and the venue photo", async ({ page }) => {
  const checkErrors = watchForErrors(page);
  await page.goto("/location");
  await Promise.all([page.waitForURL("**/about"), page.locator(".main-navigation").getByRole("link", { name: "About" }).click()]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("About");
  await expect(page.getByText(/You are cordially invited to Over the Hill/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Schedule for the weekend?" })).toBeVisible();
  await expect(page.locator("#about-schedule").getByRole("heading", { level: 3, name: "Sunday" })).toBeVisible();
  await expect(page.locator("#about-food").getByText(/no outside alcohol/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "When can I buy a ticket?" })).toBeVisible();
  await expect(page.locator("#about-where").getByRole("link", { name: "here" })).toHaveAttribute("href", "/location");
  await expect(page.getByAltText(/Out to Grass at dusk/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Complete your RSVP" })).toHaveAttribute("href", "/rsvp");
  checkErrors();
});

test("an expired link and a made-up link get friendly pages", async ({ page }) => {
  await page.goto("/rsvp/qa-token-expired");
  await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await page.goto("/rsvp/qa-token-not-a-real-one");
  await expect(page.getByRole("heading", { name: "This link isn't valid" })).toBeVisible();
});

test("a guest can have their link emailed to them", async ({ page }) => {
  await page.goto("/rsvp");
  await page.fill("#email", "delivered@resend.dev");
  await Promise.all([page.waitForNavigation(), page.getByRole("button", { name: "Email me my link" }).click()]);
  expect(new URL(page.url()).searchParams.get("sent")).toBe("1");
});

// Plus ones (src/lib/plusOnes.ts): QA Yes has paid a deposit, so by default
// they can invite one.
test("plus ones: invite one, send their link, and get the place back when they can't come", async ({ page, browser }) => {
  const checkErrors = watchForErrors(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/rsvp/qa-token-yes");
  const card = page.locator("#plus-ones");
  await expect(card.getByRole("heading", { name: "Your plus ones" })).toBeVisible();
  await expect(card).toContainText("You can invite 1 plus one.");

  await page.fill("#plus-one-name", "QA Plusone Qatest");
  await Promise.all([page.waitForNavigation(), card.getByRole("button", { name: "Invite a plus one" }).click()]);
  await expect(card).toContainText("Added QA Plusone Qatest");
  await expect(card).toContainText("QA Plusone Qatest: Not opened yet");
  await expect(card).toContainText("You've used your place.");
  await expect(page.locator("#plus-one-name")).toHaveCount(0);   // no places left, so no box
  const plusOne = sql<{ id: string; token: string; plus_one_level: number; invite_sent_at: string | null }>(
    "select id, token, plus_one_level, invite_sent_at from guests where name = 'QA Plusone Qatest' and invited_by_guest_id = 'qa-yes'",
  );
  expect(plusOne).toHaveLength(1);
  expect(plusOne[0].plus_one_level).toBe(1);
  expect(plusOne[0].invite_sent_at).not.toBeNull();             // their 30 days start now

  // the message to send them, with their own link
  await card.getByRole("button", { name: "Copy invite message" }).click();
  await expect(card.getByRole("button", { name: "Copied!" })).toBeVisible();
  const message = await page.evaluate(() => navigator.clipboard.readText());
  expect(message).toContain("Hi QA! QA has invited you to Over the Hill as their plus one");
  expect(message).toContain(`/rsvp/${plusOne[0].token}`);

  // their link works like any guest's, and they can't invite anyone (levels: 0)
  const theirs = await (await browser.newContext()).newPage();
  await theirs.goto(`/rsvp/${plusOne[0].token}?edit=1`);
  await expect(theirs.getByRole("heading", { level: 1 })).toContainText("QA, you are invited to");
  await theirs.fill("#email", "delivered@resend.dev");
  await theirs.selectOption("#attendance", "no");
  await Promise.all([theirs.waitForNavigation(), theirs.locator("form.rsvp-form button[type=submit]").click()]);
  await expect(theirs.getByRole("heading", { name: "You've told us you can't make it" })).toBeVisible();

  // saying no gives the place back
  await page.reload();
  await expect(card).toContainText("QA Plusone Qatest: Can't make it, so your place is free again");
  await page.fill("#plus-one-name", "QA Second Qatest");
  await Promise.all([page.waitForNavigation(), card.getByRole("button", { name: "Invite a plus one" }).click()]);
  await expect(card).toContainText("Added QA Second Qatest");

  // so the first one can't take it back by changing their answer
  await theirs.goto(`/rsvp/${plusOne[0].token}?edit=1`);
  await theirs.selectOption("#attendance", "yes");
  await Promise.all([theirs.waitForNavigation(), theirs.locator("form.rsvp-form button[type=submit]").click()]);
  await expect(theirs.getByRole("heading", { name: "Your place has gone" })).toBeVisible();
  expect(sql<{ attendance: string }>(`select attendance from guests where id = '${plusOne[0].id}'`)[0].attendance).toBe("no");

  // withdrawing an unanswered invite stops its link and frees the place
  const second = sql<{ token: string }>("select token from guests where name = 'QA Second Qatest'")[0];
  page.once("dialog", (dialog) => dialog.accept());
  await Promise.all([
    page.waitForNavigation(),
    card.locator("li", { hasText: "QA Second Qatest" }).getByRole("button", { name: "Withdraw invite" }).click(),
  ]);
  await expect(card).toContainText("Invite withdrawn");
  expect(sql("select 1 from guests where name = 'QA Second Qatest'")).toHaveLength(0);
  await theirs.goto(`/rsvp/${second.token}`);
  await expect(theirs.getByRole("heading", { level: 1 })).not.toContainText("you are invited");
  await expect(page.locator("#plus-one-name")).toBeVisible();

  // hosts see who's whose
  await page.goto("/admin?kind=plusOnes");
  await expect(page.locator(".admin-guests")).toContainText("Plus one of QA Yes Qatest");
  checkErrors();
});

test("plus ones: before paying, a guest is told they'll be able to bring someone", async ({ page }) => {
  await page.goto("/rsvp/qa-token-due");   // said yes, nothing paid yet
  const card = page.locator("#plus-ones");
  await expect(card.getByRole("heading", { name: "Bringing someone?" })).toBeVisible();
  await expect(card).toContainText("Once you've paid towards your ticket, you'll be able to invite 1 plus one");
  await expect(page.locator("#plus-one-name")).toHaveCount(0);
});
