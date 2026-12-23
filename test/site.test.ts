import { describe, expect, it } from "vitest";
import { paymentReminderMessage } from "../src/lib/site";

describe("paymentReminderMessage", () => {
  const link = "https://overthehill.live/rsvp/abc";
  it("asks for the deposit", () => {
    expect(paymentReminderMessage("Sam Example", { kind: "deposit", amountPence: 1500 }, 0, link)).toBe(
      "Hi Sam! Just a friendly reminder that deposits for Over the Hill are open: £15 secures your place. You can pay on your personal page: https://overthehill.live/rsvp/abc",
    );
  });
  it("asks for the whole ticket when nothing's been paid and there's no deposit", () => {
    expect(paymentReminderMessage("Sam", { kind: "balance", amountPence: 6000 }, 0, link)).toContain(
      "tickets for Over the Hill are £60, and paying secures your place",
    );
  });
  it("asks for the rest after a deposit", () => {
    expect(paymentReminderMessage("Sam", { kind: "balance", amountPence: 4500 }, 1500, link)).toContain(
      "the rest of your Over the Hill ticket (£45) is now due",
    );
  });
});
