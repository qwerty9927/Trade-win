const MAX_DECIMALS = 8;
const COMPACT_THRESHOLD = 1_000_000;

/** Number of decimals implied by a price increment such as "0.01" → 2, "1" → 0. */
export function decimalsFor(increment: string | undefined): number {
  const fraction = increment?.split(".")[1]?.replace(/0+$/, "") ?? "";
  return Math.min(fraction.length, MAX_DECIMALS);
}

function toNumber(value: string | number): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** "59,320.00" for increment "0.01". Returns "—" for non-numeric input. */
export function formatPrice(value: string | number, increment?: string): string {
  const parsed = toNumber(value);
  if (parsed === null) return "—";
  const digits = decimalsFor(increment ?? "0.01");
  return parsed.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** "+1.45%" / "-0.92%" / "0.00%". */
export function formatPercent(value: string | number): string {
  const parsed = toNumber(value);
  if (parsed === null) return "—";
  const sign = parsed > 0 ? "+" : "";
  return `${sign}${parsed.toFixed(2)}%`;
}

/** Signed absolute change, e.g. "-553.00". */
export function formatChange(value: string | number, increment?: string): string {
  const parsed = toNumber(value);
  if (parsed === null) return "—";
  const sign = parsed > 0 ? "+" : "";
  return `${sign}${formatPrice(parsed, increment)}`;
}

/** "8,412.37" below one million, "1.24M" / "3.1B" above. */
export function formatVolume(value: string | number): string {
  const parsed = toNumber(value);
  if (parsed === null) return "—";
  if (Math.abs(parsed) < COMPACT_THRESHOLD) {
    return parsed.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  return parsed.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 });
}

export type Trend = "up" | "down" | "flat";

export function trendOf(value: string | number): Trend {
  const parsed = toNumber(value) ?? 0;
  if (parsed > 0) return "up";
  if (parsed < 0) return "down";
  return "flat";
}

/** "15:22:27 UTC" */
export function formatUtcClock(date: Date): string {
  return `${date.toISOString().slice(11, 19)} UTC`;
}
