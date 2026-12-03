import { connection } from "next/server";

import { failure, proxyGet, proxyJson, proxyRequest } from "@/lib/api/proxy";

const VALID_ID = /^[a-zA-Z0-9_-]{1,64}$/;

function parseWatchlistId(raw: string): string | null {
  const trimmed = raw.trim();
  return VALID_ID.test(trimmed) ? trimmed : null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ watchlistId: string }> },
): Promise<Response> {
  await connection();
  const watchlistId = parseWatchlistId((await params).watchlistId);
  if (!watchlistId) return failure(422, "watchlist_id: invalid");
  return proxyGet(`/watchlists/${encodeURIComponent(watchlistId)}`);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ watchlistId: string }> },
): Promise<Response> {
  await connection();
  const watchlistId = parseWatchlistId((await params).watchlistId);
  if (!watchlistId) return failure(422, "watchlist_id: invalid");
  return proxyJson(`/watchlists/${encodeURIComponent(watchlistId)}`, "PATCH", request);
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ watchlistId: string }> },
): Promise<Response> {
  await connection();
  const watchlistId = parseWatchlistId((await params).watchlistId);
  if (!watchlistId) return failure(422, "watchlist_id: invalid");
  return proxyRequest(`/watchlists/${encodeURIComponent(watchlistId)}`, { method: "DELETE" });
}
