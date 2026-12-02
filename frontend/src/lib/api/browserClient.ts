import { isApiResponse } from "@/lib/api/backendClient";
import type { Interval } from "@/lib/market/intervals";
import type { Candle, MarketStats, Watchlist } from "@/types/market";

type FetchLike = typeof fetch;

/** A failed browser → Next API call. `status` is 0 when the network failed. */
export class MarketRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "MarketRequestError";
  }
}

/** Fetches a same-origin `/api/...` route and unwraps the envelope's `data`. */
export async function fetchData<T>(
  url: string,
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, { signal, headers: { Accept: "application/json" } });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new MarketRequestError("Network error", 0);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!isApiResponse(body)) {
    throw new MarketRequestError(`Unexpected response (${response.status})`, response.status);
  }
  if (!response.ok || !body.success || body.data === null) {
    throw new MarketRequestError(body.error ?? `Request failed (${response.status})`, response.status);
  }
  return body.data as T;
}

const enc = encodeURIComponent;

export function fetchCandles(
  symbol: string,
  interval: Interval,
  signal?: AbortSignal,
  fetchImpl?: FetchLike,
): Promise<Candle[]> {
  return fetchData(`/api/markets/${enc(symbol)}/candles?interval=${enc(interval)}`, signal, fetchImpl);
}

export function fetchStats(
  symbol: string,
  signal?: AbortSignal,
  fetchImpl?: FetchLike,
): Promise<MarketStats> {
  return fetchData(`/api/markets/${enc(symbol)}/stats`, signal, fetchImpl);
}

export function fetchWatchlists(signal?: AbortSignal, fetchImpl?: FetchLike): Promise<Watchlist[]> {
  return fetchData("/api/watchlists", signal, fetchImpl);
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
