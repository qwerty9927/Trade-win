/** Time zones the chart can label its times in. Candle times stay UTC seconds; only labels change. */

/** Sentinel for "whatever zone this browser is in", resolved when formatting. */
export const LOCAL_TIME_ZONE = "local";
export const DEFAULT_TIME_ZONE = "UTC";

/** Zones offered in the picker besides the browser's local zone. */
export const COMMON_TIME_ZONES = [
  "UTC",
  "America/New_York",
  "Europe/London",
  "Asia/Ho_Chi_Minh",
  "Asia/Tokyo",
] as const;

/** Mirrors lightweight-charts' `TickMarkType`, kept here so the helpers stay free of the chart library. */
export const TICK_MARK = {
  Year: 0,
  Month: 1,
  DayOfMonth: 2,
  Time: 3,
  TimeWithSeconds: 4,
} as const;

const LOCALE = "en-US";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A time zone choice: `"local"` or an IANA zone id such as `"Asia/Tokyo"`. */
export type TimeZoneChoice = string;

/** Wall-clock parts of an instant in one zone. */
export interface ZonedParts {
  readonly year: number;
  /** 1–12 */
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  /** "Mon" … "Sun" */
  readonly weekday: string;
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
const zoneNameFormatters = new Map<string, Intl.DateTimeFormat>();

/** True when the runtime knows `zone` as an IANA time zone. */
export function isValidTimeZone(zone: string): boolean {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat(LOCALE, { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The browser's own IANA zone, or UTC when the runtime cannot tell. */
export function browserTimeZone(): string {
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isValidTimeZone(zone) ? zone : DEFAULT_TIME_ZONE;
}

/** The IANA zone a choice stands for: `"local"` becomes the browser's zone. */
export function resolveTimeZone(choice: TimeZoneChoice): string {
  return choice === LOCAL_TIME_ZONE ? browserTimeZone() : choice;
}

/** A stored value as a choice, or `null` when it is missing or not a zone this runtime knows. */
export function parseTimeZoneChoice(raw: string | null): TimeZoneChoice | null {
  if (raw === null) return null;
  if (raw === LOCAL_TIME_ZONE) return raw;
  return isValidTimeZone(raw) ? raw : null;
}

/** Wall-clock parts of `utcSeconds` in `zone`. */
export function zonedParts(utcSeconds: number, zone: string): ZonedParts {
  const parts = cachedFormatter(partsFormatters, zone, {
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
  }).formatToParts(new Date(utcSeconds * 1000));
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    year: Number(pick("year")),
    month: Number(pick("month")),
    day: Number(pick("day")),
    hour: Number(pick("hour")),
    minute: Number(pick("minute")),
    second: Number(pick("second")),
    weekday: pick("weekday"),
  };
}

/** Short zone label at an instant: "UTC", "GMT+7", "EST" / "EDT" (depends on the runtime's data). */
export function timeZoneLabel(zone: string, at: Date = new Date()): string {
  if (zone === "UTC") return "UTC";
  const parts = cachedFormatter(zoneNameFormatters, zone, {
    timeZoneName: "short",
  }).formatToParts(at);
  return parts.find((part) => part.type === "timeZoneName")?.value ?? zone;
}

/** Picker label for a choice: "UTC", "Local (Asia/Ho_Chi_Minh)", "New York". */
export function timeZoneOptionLabel(choice: TimeZoneChoice): string {
  if (choice === LOCAL_TIME_ZONE) return `Local (${browserTimeZone()})`;
  if (choice === "UTC") return "UTC";
  const city = choice.split("/").at(-1) ?? choice;
  return city.replaceAll("_", " ");
}

/** Bottom-bar clock: "15:22:27 GMT+7". */
export function formatClock(date: Date, zone: string): string {
  const p = zonedParts(date.getTime() / 1000, zone);
  return `${hhmm(p)}:${pad(p.second)} ${timeZoneLabel(zone, date)}`;
}

/** "15:22 GMT+7": wall time of `utcSeconds` in `zone`, with the zone. */
export function formatTimeOfDay(utcSeconds: number, zone: string): string {
  return `${hhmm(zonedParts(utcSeconds, zone))} ${timeZoneLabel(zone, new Date(utcSeconds * 1000))}`;
}

/**
 * Crosshair label: "Fri 05 Dec '26 15:22". Daily bars show their date alone, and always the UTC
 * date, since each one is a UTC calendar day whatever zone the chart is in.
 */
export function formatCrosshairTime(utcSeconds: number, zone: string, intraday: boolean): string {
  const p = zonedParts(utcSeconds, intraday ? zone : DEFAULT_TIME_ZONE);
  const date = `${p.weekday} ${pad(p.day)} ${MONTHS[p.month - 1]} '${pad(p.year % 100)}`;
  return intraday ? `${date} ${hhmm(p)}` : date;
}

/**
 * Time-axis label. The chart picks tick positions on UTC boundaries; an intraday day/month/year
 * tick that is not midnight in `zone` is labelled "3 09:00" (zone date and wall time) so it does
 * not pass for the start of a day. Daily bars are UTC calendar days, so their ticks use UTC dates.
 */
export function formatTickMark(
  utcSeconds: number,
  tickMarkType: number,
  zone: string,
  intraday: boolean,
): string {
  const p = zonedParts(utcSeconds, intraday ? zone : DEFAULT_TIME_ZONE);
  const isDateTick = tickMarkType <= TICK_MARK.DayOfMonth;
  if (isDateTick && intraday && (p.hour !== 0 || p.minute !== 0)) return `${p.day} ${hhmm(p)}`;
  switch (tickMarkType) {
    case TICK_MARK.Year:
      return String(p.year);
    case TICK_MARK.Month:
      return MONTHS[p.month - 1];
    case TICK_MARK.DayOfMonth:
      return String(p.day);
    case TICK_MARK.TimeWithSeconds:
      return `${hhmm(p)}:${pad(p.second)}`;
    default:
      return hhmm(p);
  }
}

function hhmm(p: ZonedParts): string {
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function cachedFormatter(
  cache: Map<string, Intl.DateTimeFormat>,
  zone: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const existing = cache.get(zone);
  if (existing) return existing;
  const created = new Intl.DateTimeFormat(LOCALE, { ...options, timeZone: zone });
  cache.set(zone, created);
  return created;
}
