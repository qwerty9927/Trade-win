import { connection } from "next/server";

import { failure, proxyGet, proxyJson } from "@/lib/api/proxy";

const DEFAULT_WATCHLISTS_LIMIT = 100;

export async function GET(request: Request): Promise<Response> {
  await connection();
  const rawPage = new URL(request.url).searchParams.get("page");
  if (rawPage !== null && !isPositiveInteger(rawPage)) {
    return failure(422, "page: must be a positive integer");
  }
  const params = new URLSearchParams({ limit: String(DEFAULT_WATCHLISTS_LIMIT) });
  if (rawPage !== null) params.set("page", rawPage);
  return proxyGet(`/watchlists?${params.toString()}`);
}

export async function POST(request: Request): Promise<Response> {
  await connection();
  return proxyJson("/watchlists", "POST", request);
}

function isPositiveInteger(raw: string): boolean {
  return /^[1-9]\d{0,5}$/.test(raw);
}
