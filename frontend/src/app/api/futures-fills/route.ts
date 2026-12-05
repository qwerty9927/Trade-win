import { connection } from "next/server";

import { failure, proxyGet, proxyJson } from "@/lib/api/proxy";
import { normalizeProductId } from "@/lib/market/chartParams";

/** Fills shown in the panel's history: the most recent page is enough. */
const FUTURES_FILLS_LIMIT = 50;

export async function GET(request: Request): Promise<Response> {
  await connection();
  const { searchParams } = new URL(request.url);
  const productId = normalizeProductId(searchParams.get("product_id"));
  if (!productId) {
    return failure(422, "product_id: must look like BASE-QUOTE, e.g. BTC-USD");
  }
  const rawPage = searchParams.get("page");
  if (rawPage !== null && !/^[1-9]\d{0,5}$/.test(rawPage)) {
    return failure(422, "page: must be a positive integer");
  }
  const params = new URLSearchParams({ product_id: productId, limit: String(FUTURES_FILLS_LIMIT) });
  if (rawPage !== null) params.set("page", rawPage);
  return proxyGet(`/futures-fills?${params.toString()}`);
}

/** Records one of your own futures fills; the backend only stores it. */
export async function POST(request: Request): Promise<Response> {
  await connection();
  return proxyJson("/futures-fills", "POST", request);
}
