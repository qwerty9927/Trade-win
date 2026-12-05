import { connection } from "next/server";

import { failure, proxyJson } from "@/lib/api/proxy";

/** Mirrors the backend's trade id rule: 1-128 printable characters without spaces. */
const VALID_TRADE_ID = /^[^\s\p{Cc}]{1,128}$/u;

/** Edits a fill's take profit / stop loss or whether its box shows on the chart. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ tradeId: string }> },
): Promise<Response> {
  await connection();
  const tradeId = (await params).tradeId.trim();
  if (!VALID_TRADE_ID.test(tradeId)) return failure(422, "trade_id: invalid");
  return proxyJson(`/futures-fills/${encodeURIComponent(tradeId)}`, "PATCH", request);
}
