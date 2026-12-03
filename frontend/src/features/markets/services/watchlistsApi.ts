import { sendEnvelope, sendRequest } from "@/lib/api/browserClient";
import type {
  CreateWatchlistPayload,
  UpdateWatchlistPayload,
  Watchlist,
} from "@/types/market";

type FetchLike = typeof fetch;

const enc = encodeURIComponent;

/** Safety cap so a misbehaving backend can never make watchlist pagination loop forever. */
const MAX_WATCHLIST_PAGES = 20;

/**
 * Loads watchlists across pages until `meta.total` is reached, matching backend order.
 */
export async function fetchAllWatchlists(
  signal?: AbortSignal,
  fetchImpl?: FetchLike,
): Promise<Watchlist[]> {
  const collected: Watchlist[][] = [];
  let loaded = 0;

  for (let page = 1; page <= MAX_WATCHLIST_PAGES; page += 1) {
    const url = page === 1 ? "/api/watchlists" : `/api/watchlists?page=${page}`;
    const { data, meta } = await sendEnvelope<Watchlist[]>(
      url,
      { method: "GET", signal },
      fetchImpl,
    );
    collected.push(data);
    loaded += data.length;
    if (data.length === 0 || meta === null || loaded >= meta.total) break;
  }
  return collected.flat();
}

export function createWatchlist(
  payload: CreateWatchlistPayload,
  fetchImpl?: FetchLike,
): Promise<Watchlist> {
  return sendRequest<Watchlist>(
    "/api/watchlists",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    fetchImpl,
  );
}

export function updateWatchlist(
  watchlistId: string,
  payload: UpdateWatchlistPayload,
  fetchImpl?: FetchLike,
): Promise<Watchlist> {
  return sendRequest<Watchlist>(
    `/api/watchlists/${enc(watchlistId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    fetchImpl,
  );
}

export function deleteWatchlist(watchlistId: string, fetchImpl?: FetchLike): Promise<void> {
  return sendRequest<void>(
    `/api/watchlists/${enc(watchlistId)}`,
    { method: "DELETE" },
    fetchImpl,
  );
}
