import { connection } from "next/server";

import { failure, proxyGet, proxyRequest } from "@/lib/api/proxy";
import { normalizeProductId } from "@/lib/market/chartParams";
import { isInterval } from "@/lib/market/intervals";

const DEFAULT_DRAWINGS_LIMIT = 100;

export async function GET(request: Request): Promise<Response> {
  await connection();
  const { searchParams } = new URL(request.url);
  const productId = normalizeProductId(searchParams.get("product_id"));
  if (!productId) {
    return failure(422, "product_id: must look like BASE-QUOTE, e.g. BTC-USD");
  }
  const rawInterval = searchParams.get("interval");
  if (rawInterval && !isInterval(rawInterval)) {
    return failure(422, "interval: unsupported");
  }
  const params = new URLSearchParams({
    product_id: productId,
    limit: String(DEFAULT_DRAWINGS_LIMIT),
  });
  if (rawInterval) params.set("interval", rawInterval);
  return proxyGet(`/drawings?${params.toString()}`);
}

export async function POST(request: Request): Promise<Response> {
  await connection();
  let rawBody: string;
  try {
    rawBody = await request.text();
    JSON.parse(rawBody);
  } catch {
    return failure(400, "Invalid JSON payload");
  }
  return proxyRequest("/drawings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: rawBody,
  });
}

export async function PATCH(request: Request): Promise<Response> {
  await connection();
  const productId = normalizeProductId(new URL(request.url).searchParams.get("product_id"));
  if (!productId) {
    return failure(422, "product_id: must look like BASE-QUOTE, e.g. BTC-USD");
  }
  let rawBody: string;
  try {
    rawBody = await request.text();
    JSON.parse(rawBody);
  } catch {
    return failure(400, "Invalid JSON payload");
  }
  return proxyRequest(`/drawings?product_id=${encodeURIComponent(productId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: rawBody,
  });
}

export async function DELETE(request: Request): Promise<Response> {
  await connection();
  const productId = normalizeProductId(new URL(request.url).searchParams.get("product_id"));
  if (!productId) {
    return failure(422, "product_id: must look like BASE-QUOTE, e.g. BTC-USD");
  }
  return proxyRequest(`/drawings?product_id=${encodeURIComponent(productId)}`, {
    method: "DELETE",
  });
}
