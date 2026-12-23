import { describe, expect, it } from "vitest";
import { isRecentSend, nextQueueRun, timeAgo } from "../src/lib/emailLog";

describe("nextQueueRun", () => {
  it("is 7 minutes past this hour, or the next if that's gone", () => {
    expect(nextQueueRun(new Date("2026-12-23T08:05:00Z")).toISOString()).toBe("2026-12-23T08:07:00.000Z");
    expect(nextQueueRun(new Date("2026-12-23T08:07:00Z")).toISOString()).toBe("2026-12-23T09:07:00.000Z");
    expect(nextQueueRun(new Date("2026-12-23T23:30:00Z")).toISOString()).toBe("2026-12-24T00:07:00.000Z");
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  it("says it roughly", () => {
    expect(timeAgo("2026-12-23T11:59:50Z", now)).toBe("just now");
    expect(timeAgo("2026-12-23T11:59:00Z", now)).toBe("1 minute ago");
    expect(timeAgo("2026-12-23T11:15:00Z", now)).toBe("45 minutes ago");
    expect(timeAgo("2026-12-23T08:00:00Z", now)).toBe("4 hours ago");
    expect(timeAgo("2026-12-20T12:00:00Z", now)).toBe("3 days ago");
  });
});

describe("isRecentSend", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  it("is within the last day", () => {
    expect(isRecentSend("2026-12-23T08:08:50Z", now)).toBe(true);
    expect(isRecentSend("2026-12-22T11:59:00Z", now)).toBe(false);
    expect(isRecentSend(null, now)).toBe(false);
  });
});
