import { isApiResponse } from "@/lib/api/backendClient";
import type { Interval } from "@/lib/market/intervals";
import type { PageMeta } from "@/types/api";
import type { Candle, MarketStats, Watchlist } from "@/types/market";

type FetchLike = typeof fetch;

export interface ApiEnvelopeData<T> {
  readonly data: T;
  readonly meta: PageMeta | null;
}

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

/** Sends a same-origin `/api/...` request and unwraps `{ data, meta }` (204 returns `undefined`). */
export async function sendEnvelope<T>(
  url: string,
  init: RequestInit = {},
  fetchImpl: FetchLike = fetch,
): Promise<ApiEnvelopeData<T>> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      ...init,
      headers: { Accept: "application/json", ...init.headers },
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new MarketRequestError("Network error", 0);
  }
  if (response.status === 204) {
    return { data: undefined as T, meta: null };
  }
  const body: unknown = await response.json().catch(() => null);
  if (!isApiResponse(body)) {
    throw new MarketRequestError(`Unexpected response (${response.status})`, response.status);
  }
  if (!response.ok || !body.success || body.data === null) {
    throw new MarketRequestError(body.error ?? `Request failed (${response.status})`, response.status);
  }
  return { data: body.data as T, meta: body.meta };
}

/** Sends a same-origin `/api/...` request and unwraps the envelope's `data`. */
export async function sendRequest<T>(
  url: string,
  init: RequestInit = {},
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  const { data } = await sendEnvelope<T>(url, init, fetchImpl);
  return data;
}

/** Fetches a same-origin `/api/...` route and unwraps the envelope's `data`. */
export async function fetchData<T>(
  url: string,
  signal?: AbortSignal,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  return sendRequest<T>(url, { signal }, fetchImpl);
}

const enc = encodeURIComponent;

/** One page of candles oldest first, ending now or at `endSecs` (Unix seconds) when given. */
export function fetchCandles(
  symbol: string,
  interval: Interval,
  signal?: AbortSignal,
  fetchImpl?: FetchLike,
  endSecs?: number,
): Promise<Candle[]> {
  const end = endSecs === undefined ? "" : `&end=${enc(toRfc3339(endSecs))}`;
  return fetchData(
    `/api/markets/${enc(symbol)}/candles?interval=${enc(interval)}${end}`,
    signal,
    fetchImpl,
  );
}

function toRfc3339(unixSecs: number): string {
  return new Date(unixSecs * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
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
