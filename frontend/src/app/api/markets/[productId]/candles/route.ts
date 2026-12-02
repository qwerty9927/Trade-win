import { failure, proxyGet } from "@/lib/api/proxy";
import { normalizeProductId } from "@/lib/market/chartParams";
import { isInterval } from "@/lib/market/intervals";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ productId: string }> },
): Promise<Response> {
  const productId = normalizeProductId((await params).productId);
  const interval = new URL(request.url).searchParams.get("interval") ?? "1h";
  if (!productId) return failure(422, "product_id: must look like BASE-QUOTE, e.g. BTC-USD");
  if (!isInterval(interval)) return failure(422, "interval: unsupported");
  return proxyGet(`/markets/${productId}/candles?interval=${interval}`);
}
