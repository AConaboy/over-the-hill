import { describe, expect, it } from "vitest";
import { DEFAULT_PLUS_ONE_SETTINGS, placesUsed, plusOneAllowance } from "../src/lib/plusOnes";
import { plusOneMessage } from "../src/lib/site";

// Just the fields plusOneAllowance reads: a guest who's coming and has paid
// a deposit, one of the hosts' own guests (level 0).
const paid = {
  attendance: "yes" as const,
  status: "rsvp_yes" as const,
  amount_paid_pence: 2000,
  plus_one_level: 0,
  plus_ones_allowed: null,
};

describe("plusOneAllowance", () => {
  it("gives a guest who has paid something the default", () => {
    expect(plusOneAllowance(paid, DEFAULT_PLUS_ONE_SETTINGS)).toBe(1);
    expect(plusOneAllowance(paid, { perGuest: 3, levels: 0 })).toBe(3);
  });

  it("gives nobody plus ones before they've paid, but says how many they'll get", () => {
    const unpaid = { ...paid, amount_paid_pence: 0 };
    expect(plusOneAllowance(unpaid, DEFAULT_PLUS_ONE_SETTINGS)).toBe(0);
    expect(plusOneAllowance(unpaid, DEFAULT_PLUS_ONE_SETTINGS, { assumePaid: true })).toBe(1);
    expect(plusOneAllowance({ ...paid, amount_paid_pence: null }, DEFAULT_PLUS_ONE_SETTINGS)).toBe(0);
  });

  it("gives none to anyone not coming, or whose place is cancelled, whatever a host set", () => {
    expect(plusOneAllowance({ ...paid, attendance: "no" }, DEFAULT_PLUS_ONE_SETTINGS)).toBe(0);
    expect(plusOneAllowance({ ...paid, attendance: "pending" }, DEFAULT_PLUS_ONE_SETTINGS)).toBe(0);
    expect(plusOneAllowance({ ...paid, status: "cancelled", plus_ones_allowed: 2 }, DEFAULT_PLUS_ONE_SETTINGS)).toBe(0);
  });

  it("lets plus ones invite their own only as many levels down as the setting allows", () => {
    const plusOne = { ...paid, plus_one_level: 1 };
    const plusOnesPlusOne = { ...paid, plus_one_level: 2 };
    expect(plusOneAllowance(plusOne, { perGuest: 1, levels: 0 })).toBe(0);
    expect(plusOneAllowance(plusOne, { perGuest: 1, levels: 1 })).toBe(1);
    expect(plusOneAllowance(plusOnesPlusOne, { perGuest: 1, levels: 1 })).toBe(0);
    expect(plusOneAllowance(plusOnesPlusOne, { perGuest: 1, levels: 2 })).toBe(1);
  });

  it("uses a host's own number instead, paid or not, at any level", () => {
    expect(plusOneAllowance({ ...paid, plus_ones_allowed: 3 }, DEFAULT_PLUS_ONE_SETTINGS)).toBe(3);
    expect(plusOneAllowance({ ...paid, plus_ones_allowed: 0 }, DEFAULT_PLUS_ONE_SETTINGS)).toBe(0);
    expect(plusOneAllowance({ ...paid, amount_paid_pence: 0, plus_ones_allowed: 2 }, DEFAULT_PLUS_ONE_SETTINGS)).toBe(2);
    expect(plusOneAllowance({ ...paid, plus_one_level: 3, plus_ones_allowed: 1 }, DEFAULT_PLUS_ONE_SETTINGS)).toBe(1);
  });
});

describe("placesUsed", () => {
  it("counts plus ones who haven't said no, and whose place isn't cancelled", () => {
    expect(
      placesUsed([
        { attendance: "pending", status: "invited" },
        { attendance: "yes", status: "rsvp_yes" },
        { attendance: "no", status: "rsvp_no" },
        { attendance: "yes", status: "cancelled" },
      ]),
    ).toBe(2);
  });
});

describe("plusOneMessage", () => {
  it("greets the plus one, says who invited them, and gives their link", () => {
    expect(plusOneMessage("Alex Example", "Sam Example", "https://overthehill.live/rsvp/abc")).toBe(
      "Hi Alex! Sam has invited you to Over the Hill as their plus one, 13–15 August 2027 at Out to Grass. Here's your personal link to RSVP: https://overthehill.live/rsvp/abc",
    );
  });
});
