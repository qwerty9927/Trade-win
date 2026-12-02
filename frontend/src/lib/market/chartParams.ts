import { type Interval, parseInterval } from "@/lib/market/intervals";

export const DEFAULT_SYMBOL = "BTC-USD";

const PRODUCT_ID = /^[A-Z0-9]{1,12}-[A-Z0-9]{1,12}$/;

/** Upper-cased `BASE-QUOTE` id, or `null` when malformed. */
export function normalizeProductId(raw: string | null | undefined): string | null {
  const id = raw?.trim().toUpperCase() ?? "";
  return PRODUCT_ID.test(id) ? id : null;
}

export interface ChartParams {
  readonly symbol: string;
  readonly interval: Interval;
}

type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Reads `?symbol=&interval=`, falling back to BTC-USD / 1h for missing or invalid values. */
export function parseChartParams(searchParams: SearchParams): ChartParams {
  return {
    symbol: normalizeProductId(first(searchParams.symbol)) ?? DEFAULT_SYMBOL,
    interval: parseInterval(first(searchParams.interval)),
  };
}

export function chartHref({ symbol, interval }: ChartParams): string {
  return `/chart?${new URLSearchParams({ symbol, interval }).toString()}`;
}
