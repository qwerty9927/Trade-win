import { describe, expect, test } from "vitest";

import {
  formatClock,
  formatCrosshairTime,
  formatTickMark,
  formatTimeOfDay,
  isValidTimeZone,
  LOCAL_TIME_ZONE,
  parseTimeZoneChoice,
  resolveTimeZone,
  TICK_MARK,
  timeZoneOptionLabel,
  zonedParts,
} from "@/features/chart/utils/timeZone";

/** 2026-12-05T08:15:24Z, a Saturday. */
const MORNING = Date.UTC(2026, 11, 5, 8, 15, 24) / 1000;
/** 2026-12-05T00:00:00Z */
const UTC_MIDNIGHT = Date.UTC(2026, 11, 5) / 1000;
/** 2026-07-01T12:00:00Z, during US daylight saving time. */
const SUMMER_NOON = Date.UTC(2026, 6, 1, 12) / 1000;

describe("zonedParts", () => {
  test("returns UTC wall time for UTC", () => {
    expect(zonedParts(MORNING, "UTC")).toEqual({
      year: 2026,
      month: 12,
      day: 5,
      hour: 8,
      minute: 15,
      second: 24,
      weekday: "Sat",
    });
  });

  test("shifts into the zone, crossing the date line backwards", () => {
    const parts = zonedParts(UTC_MIDNIGHT, "America/New_York");
    expect([parts.day, parts.hour, parts.weekday]).toEqual([4, 19, "Fri"]);
  });

  test("follows daylight saving time", () => {
    expect(zonedParts(SUMMER_NOON, "America/New_York").hour).toBe(8);
  });
});

describe("parseTimeZoneChoice", () => {
  test("accepts the local sentinel and known zones", () => {
    expect(parseTimeZoneChoice(LOCAL_TIME_ZONE)).toBe(LOCAL_TIME_ZONE);
    expect(parseTimeZoneChoice("Asia/Tokyo")).toBe("Asia/Tokyo");
  });

  test("rejects missing and unknown values", () => {
    expect(parseTimeZoneChoice(null)).toBeNull();
    expect(parseTimeZoneChoice("")).toBeNull();
    expect(parseTimeZoneChoice("Mars/Olympus")).toBeNull();
  });
});

describe("resolveTimeZone", () => {
  test("resolves local to the browser zone and keeps explicit zones", () => {
    expect(isValidTimeZone(resolveTimeZone(LOCAL_TIME_ZONE))).toBe(true);
    expect(resolveTimeZone("Europe/London")).toBe("Europe/London");
  });
});

describe("timeZoneOptionLabel", () => {
  test("names zones by their city", () => {
    expect(timeZoneOptionLabel("UTC")).toBe("UTC");
    expect(timeZoneOptionLabel("America/New_York")).toBe("New York");
    expect(timeZoneOptionLabel("Asia/Ho_Chi_Minh")).toBe("Ho Chi Minh");
    expect(timeZoneOptionLabel(LOCAL_TIME_ZONE)).toMatch(/^Local \(.+\)$/);
  });
});

describe("formatClock", () => {
  test("keeps the UTC clock format", () => {
    expect(formatClock(new Date(MORNING * 1000), "UTC")).toBe("08:15:24 UTC");
  });

  test("shows wall time and offset in another zone", () => {
    expect(formatClock(new Date(MORNING * 1000), "Asia/Ho_Chi_Minh")).toBe("15:15:24 GMT+7");
  });
});

describe("formatTimeOfDay", () => {
  test("shows hours and minutes with the zone", () => {
    expect(formatTimeOfDay(MORNING, "UTC")).toBe("08:15 UTC");
    expect(formatTimeOfDay(MORNING, "Asia/Tokyo")).toBe("17:15 GMT+9");
  });
});

describe("formatCrosshairTime", () => {
  test("shows date and time for intraday bars", () => {
    expect(formatCrosshairTime(MORNING, "UTC", true)).toBe("Sat 05 Dec '26 08:15");
    expect(formatCrosshairTime(MORNING, "Asia/Tokyo", true)).toBe("Sat 05 Dec '26 17:15");
  });

  test("shows the bar's UTC date alone for daily bars, in any zone", () => {
    expect(formatCrosshairTime(UTC_MIDNIGHT, "UTC", false)).toBe("Sat 05 Dec '26");
    expect(formatCrosshairTime(UTC_MIDNIGHT, "America/New_York", false)).toBe("Sat 05 Dec '26");
  });
});

describe("formatTickMark", () => {
  test("labels time ticks with zone wall time", () => {
    expect(formatTickMark(MORNING, TICK_MARK.Time, "UTC", true)).toBe("08:15");
    expect(formatTickMark(MORNING, TICK_MARK.Time, "Asia/Tokyo", true)).toBe("17:15");
    expect(formatTickMark(MORNING, TICK_MARK.TimeWithSeconds, "UTC", true)).toBe("08:15:24");
  });

  test("labels date ticks that are midnight in the zone", () => {
    expect(formatTickMark(UTC_MIDNIGHT, TICK_MARK.DayOfMonth, "UTC", true)).toBe("5");
    expect(formatTickMark(UTC_MIDNIGHT, TICK_MARK.Month, "UTC", true)).toBe("Dec");
    expect(formatTickMark(UTC_MIDNIGHT, TICK_MARK.Year, "UTC", true)).toBe("2026");
  });

  test("labels an intraday UTC-midnight tick with the zone's date and wall time when it is not midnight there", () => {
    expect(formatTickMark(UTC_MIDNIGHT, TICK_MARK.DayOfMonth, "America/New_York", true)).toBe(
      "4 19:00",
    );
    expect(formatTickMark(UTC_MIDNIGHT, TICK_MARK.Month, "Asia/Tokyo", true)).toBe("5 09:00");
  });

  test("labels daily bars by their UTC date in any zone", () => {
    const decemberFirst = Date.UTC(2026, 11, 1) / 1000;
    expect(formatTickMark(UTC_MIDNIGHT, TICK_MARK.DayOfMonth, "America/New_York", false)).toBe(
      "5",
    );
    expect(formatTickMark(decemberFirst, TICK_MARK.Month, "America/New_York", false)).toBe("Dec");
  });
});
