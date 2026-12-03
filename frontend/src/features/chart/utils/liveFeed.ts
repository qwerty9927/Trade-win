import type { ChartBar } from "@/lib/market/candles";
import type { MarketStats } from "@/types/market";

/** Upstream link state reported by the backend. */
export type LiveState = "connecting" | "live" | "reconnecting";

export interface LiveTrade {
  readonly productId: string;
  readonly tradeId: number;
  /** Unix seconds (fractional). */
  readonly time: number;
  readonly price: number;
  readonly size: number;
}

/** Ticker fields keep their decimal strings for exact display. */
export interface LiveTicker {
  readonly productId: string;
  readonly price: string;
  readonly open24h: string;
  readonly high24h: string;
  readonly low24h: string;
  readonly volume24h: string;
}

export type LiveMessage =
  | { readonly type: "status"; readonly state: LiveState }
  | { readonly type: "trade"; readonly trade: LiveTrade }
  | { readonly type: "ticker"; readonly ticker: LiveTicker }
  | { readonly type: "lagged" };

const LIVE_STATES: readonly string[] = ["connecting", "live", "reconnecting"];
const BASE_DELAY_MS = 1_000;
/** Bars kept in memory; a long session on a busy market would otherwise grow without bound. */
export const MAX_BARS = 5_000;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const MAX_DELAY_MS = 30_000;

type Json = Readonly<Record<string, unknown>>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decimal(value: unknown): string | null {
  return typeof value === "string" && DECIMAL.test(value) ? value : null;
}

function parseTrade(msg: Json): LiveMessage | null {
  const price = Number(decimal(msg.price));
  const size = Number(decimal(msg.size));
  const time = typeof msg.time === "string" ? Date.parse(msg.time) / 1000 : Number.NaN;
  const valid =
    typeof msg.product_id === "string" &&
    Number.isInteger(msg.trade_id) &&
    [price, size, time].every(Number.isFinite);
  if (!valid) return null;
  return {
    type: "trade",
    trade: {
      productId: msg.product_id as string,
      tradeId: msg.trade_id as number,
      time,
      price,
      size,
    },
  };
}

function parseTicker(msg: Json): LiveMessage | null {
  const fields = [msg.price, msg.open_24h, msg.high_24h, msg.low_24h, msg.volume_24h].map(decimal);
  if (typeof msg.product_id !== "string" || fields.some((f) => f === null)) return null;
  const [price, open24h, high24h, low24h, volume24h] = fields as string[];
  return {
    type: "ticker",
    ticker: { productId: msg.product_id, price, open24h, high24h, low24h, volume24h },
  };
}

/** Parses one WebSocket frame; `null` for anything malformed or unknown. */
export function parseLiveMessage(raw: unknown): LiveMessage | null {
  let msg: unknown;
  try {
    msg = typeof raw === "string" ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
  if (!isObject(msg)) return null;
  switch (msg.type) {
    case "status":
      return LIVE_STATES.includes(msg.state as string)
        ? { type: "status", state: msg.state as LiveState }
        : null;
    case "trade":
      return parseTrade(msg);
    case "ticker":
      return parseTicker(msg);
    case "lagged":
      return { type: "lagged" };
    default:
      return null;
  }
}

/**
 * Folds a trade into the bars (oldest first) without mutating them: it updates the current
 * bucket or opens the next one. Trades older than the last bucket are ignored.
 */
export function applyTrade(
  bars: readonly ChartBar[],
  trade: LiveTrade,
  intervalSecs: number,
): readonly ChartBar[] {
  const bucket = Math.floor(trade.time / intervalSecs) * intervalSecs;
  const last = bars.at(-1);
  const opened: ChartBar = {
    time: bucket,
    open: trade.price,
    high: trade.price,
    low: trade.price,
    close: trade.price,
    volume: trade.size,
  };
  if (!last || bucket > last.time) return [...bars, opened].slice(-MAX_BARS);
  if (bucket < last.time) return bars;
  const updated: ChartBar = {
    ...last,
    high: Math.max(last.high, trade.price),
    low: Math.min(last.low, trade.price),
    close: trade.price,
    volume: last.volume + trade.size,
  };
  return [...bars.slice(0, -1), updated];
}

/** Exponential backoff (1s, 2s, 4s … 30s) with jitter between 50% and 100%. */
export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempt));
  return Math.round(ceiling * (0.5 + 0.5 * random()));
}

/** Whole seconds from `now` until `at` (both epoch ms), rounded up and never negative. */
export function secondsUntil(at: number, now: number): number {
  return Math.max(0, Math.ceil((at - now) / 1000));
}

export function liveSocketUrl(base: string, symbol: string): string {
  return `${base}/${encodeURIComponent(symbol)}`;
}

/** Rolling 24h figures from a live ticker, in the same shape as the REST stats. */
export function tickerToStats(ticker: LiveTicker): MarketStats {
  const price = Number(ticker.price);
  const open = Number(ticker.open24h);
  const change = price - open;
  return {
    open: ticker.open24h,
    high: ticker.high24h,
    low: ticker.low24h,
    last: ticker.price,
    volume: ticker.volume24h,
    change: String(change),
    change_percent: open === 0 ? "0" : ((change / open) * 100).toFixed(2),
  };
}
