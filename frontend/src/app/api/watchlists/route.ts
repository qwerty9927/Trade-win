import { connection } from "next/server";

import { proxyGet } from "@/lib/api/proxy";

const SIDEBAR_WATCHLIST_LIMIT = 20;

export async function GET(): Promise<Response> {
  await connection();
  return proxyGet(`/watchlists?limit=${SIDEBAR_WATCHLIST_LIMIT}`);
}
