import { ApiError, apiFetch } from "@/lib/api/backendClient";
import { BACKEND_TIMEOUT_MS } from "@/lib/api/proxy";
import type { Market } from "@/types/market";

type FetchLike = typeof fetch;

export type MarketsResult =
  | { readonly ok: true; readonly markets: readonly Market[] }
  | { readonly ok: false; readonly error: string };

/** Server-side: every tradable market. Never throws; failures come back as `{ok:false}`. */
export async function loadMarkets(fetchImpl?: FetchLike): Promise<MarketsResult> {
  try {
    const { success, data, error } = await apiFetch<Market[]>(
      "/markets",
      { cache: "no-store", signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS) },
      fetchImpl,
    );
    if (success && data) return { ok: true, markets: data };
    return { ok: false, error: error ?? "Market list unavailable" };
  } catch (err) {
    return { ok: false, error: err instanceof ApiError ? err.message : "Market list unavailable" };
  }
}
