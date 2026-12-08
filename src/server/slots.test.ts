import { describe, expect, it } from "vitest";
import { renderMergeFields, withUnsubscribeLink } from "./merge";
import { openSlots, zonedTime } from "./slots";

const weekdays = [1, 2, 3, 4, 5].map((day) => ({ day, start: "09:00", end: "11:00" }));

describe("openSlots", () => {
  // Monday 2026-03-02 07:00 UTC
  const now = Date.UTC(2026, 2, 2, 7, 0);

  it("lists slots inside the windows, after the notice", () => {
    const slots = openSlots({ availability: weekdays, timezone: "UTC", duration: 60, noticeHours: 1 }, now, [], 0);
    expect(slots).toEqual(["2026-03-02T09:00:00.000Z", "2026-03-02T10:00:00.000Z"]);
  });

  it("drops slots inside the notice and busy ones", () => {
    const busy = [{ start: Date.UTC(2026, 2, 2, 10, 0), end: Date.UTC(2026, 2, 2, 10, 30) }];
    const slots = openSlots({ availability: weekdays, timezone: "UTC", duration: 30, noticeHours: 2.5 }, now, busy, 0);
    expect(slots).toEqual(["2026-03-02T09:30:00.000Z", "2026-03-02T10:30:00.000Z"]);
  });

  it("reads windows in the page's time zone", () => {
    const slots = openSlots({ availability: weekdays, timezone: "America/New_York", duration: 60, noticeHours: 0 }, now, [], 0);
    expect(slots[0]).toBe("2026-03-02T14:00:00.000Z");
  });

  it("skips days without a window", () => {
    const saturday = Date.UTC(2026, 2, 7, 7, 0);
    expect(openSlots({ availability: weekdays, timezone: "UTC", duration: 60, noticeHours: 0 }, saturday, [], 1)).toEqual([]);
  });
});

describe("zonedTime", () => {
  it("follows daylight saving", () => {
    expect(new Date(zonedTime(2026, 7, 1, 9 * 60, "Europe/Berlin")).toISOString()).toBe("2026-07-01T07:00:00.000Z");
    expect(new Date(zonedTime(2026, 1, 15, 9 * 60, "Europe/Berlin")).toISOString()).toBe("2026-01-15T08:00:00.000Z");
  });
});

describe("merge fields", () => {
  it("fills the known fields and keeps the rest", () => {
    expect(renderMergeFields("Hi {{first_name}} at {{ company }}, {{title}} {{other}}", { firstName: "Ada", title: "CTO", company: "Loom Works" })).toBe("Hi Ada at Loom Works, CTO {{other}}");
  });

  it("ends mail with the unsubscribe link", () => {
    expect(withUnsubscribeLink("Hello\n", "https://app.example/u/abc")).toBe("Hello\n\n--\nUnsubscribe: https://app.example/u/abc\n");
  });
});
