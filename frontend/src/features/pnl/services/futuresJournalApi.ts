import type {
  FuturesFill,
  FuturesFillChanges,
  FuturesFillInput,
  FuturesPosition,
} from "@/features/pnl/types/futuresJournal";
import { fetchData, sendRequest } from "@/lib/api/browserClient";

type FetchLike = typeof fetch;

const enc = encodeURIComponent;
/** Exponent-free digits for numbers `String()` would print as `1e-7` or `1e+21`. */
const PLAIN_DIGITS = 15;

export function fetchFuturesPosition(
  symbol: string,
  signal?: AbortSignal,
  fetchImpl?: FetchLike,
): Promise<FuturesPosition> {
  return fetchData(`/api/futures-position/${enc(symbol)}`, signal, fetchImpl);
}

/** The most recent page of a symbol's futures fills, newest first. */
export function fetchFuturesFills(
  symbol: string,
  signal?: AbortSignal,
  fetchImpl?: FetchLike,
): Promise<FuturesFill[]> {
  return fetchData(`/api/futures-fills?product_id=${enc(symbol)}`, signal, fetchImpl);
}

/** Stores a fill you made elsewhere. It is only recorded; nothing is sent to an exchange. */
export function recordFuturesFill(input: FuturesFillInput, fetchImpl?: FetchLike): Promise<FuturesFill> {
  return postFill(
    {
      trade_id: `manual-${crypto.randomUUID()}`,
      product_id: input.productId,
      side: input.side,
      price: toDecimalString(input.price),
      size: toDecimalString(input.size),
      commission: toDecimalString(input.fee),
      leverage: input.leverage,
      trade_time: input.time.toISOString(),
      trade_type: "FILL",
      ...exitLevelsPayload(input),
    },
    fetchImpl,
  );
}

/** Edits a fill's take profit / stop loss or whether its box shows on the chart. */
export function updateFuturesFill(
  tradeId: string,
  changes: FuturesFillChanges,
  fetchImpl?: FetchLike,
): Promise<FuturesFill> {
  return sendRequest<FuturesFill>(
    `/api/futures-fills/${enc(tradeId)}`,
    { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) },
    fetchImpl,
  );
}

/** Formats a price the way the backend's decimals expect, with no exponent. */
export function toDecimalString(value: number): string {
  const text = String(value);
  if (!/e/i.test(text)) return text;
  return value.toLocaleString("en-US", { useGrouping: false, maximumSignificantDigits: PLAIN_DIGITS });
}

function exitLevelsPayload({ takeProfit, stopLoss }: FuturesFillInput): Record<string, string> {
  if (takeProfit === null || stopLoss === null) return {};
  return { take_profit: toDecimalString(takeProfit), stop_loss: toDecimalString(stopLoss) };
}

/** Removes `fill` from the position by recording a REVERSAL that names it. */
export function reverseFuturesFill(fill: FuturesFill, now: Date, fetchImpl?: FetchLike): Promise<FuturesFill> {
  return postFill(
    {
      trade_id: `reversal-${crypto.randomUUID()}`,
      product_id: fill.product_id,
      side: fill.side,
      price: fill.price,
      size: fill.size,
      commission: "0",
      leverage: fill.leverage,
      trade_time: now.toISOString(),
      trade_type: "REVERSAL",
      original_trade_id: fill.trade_id,
    },
    fetchImpl,
  );
}

function postFill(payload: Record<string, unknown>, fetchImpl?: FetchLike): Promise<FuturesFill> {
  return sendRequest<FuturesFill>(
    "/api/futures-fills",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    fetchImpl,
  );
}
