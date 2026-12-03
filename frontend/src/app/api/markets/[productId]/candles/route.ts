import { failure, proxyGet } from "@/lib/api/proxy";
import { normalizeProductId } from "@/lib/market/chartParams";
import { isInterval } from "@/lib/market/intervals";

/** UTC RFC 3339 at second precision, the only `end` shape the browser client sends. */
const END_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ productId: string }> },
): Promise<Response> {
  const productId = normalizeProductId((await params).productId);
  const search = new URL(request.url).searchParams;
  const interval = search.get("interval") ?? "1h";
  const end = search.get("end");
  if (!productId) return failure(422, "product_id: must look like BASE-QUOTE, e.g. BTC-USD");
  if (!isInterval(interval)) return failure(422, "interval: unsupported");
  if (end !== null && !END_PATTERN.test(end)) return failure(422, "end: must be an RFC 3339 timestamp");
  const endParam = end === null ? "" : `&end=${encodeURIComponent(end)}`;
  return proxyGet(`/markets/${productId}/candles?interval=${interval}${endParam}`);
}
