import { connection } from "next/server";

import { failure, proxyGet } from "@/lib/api/proxy";
import { normalizeProductId } from "@/lib/market/chartParams";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ productId: string }> },
): Promise<Response> {
  await connection();
  const productId = normalizeProductId((await params).productId);
  if (!productId) {
    return failure(422, "product_id: must look like BASE-QUOTE, e.g. BTC-USD");
  }
  return proxyGet(`/futures-position/${encodeURIComponent(productId)}`);
}
