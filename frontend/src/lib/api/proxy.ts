import { isApiResponse } from "@/lib/api/client";
import { getApiBaseUrl } from "@/lib/config";

type FetchLike = typeof fetch;

/** Server → backend calls give up after this, so a stalled backend can't hang the page. */
export const BACKEND_TIMEOUT_MS = 15_000;

/** A `{success:false}` envelope response, matching the backend's error shape. */
export function failure(status: number, error: string): Response {
  return Response.json({ success: false, data: null, error, meta: null }, { status });
}

/**
 * Forwards a GET to the backend (server-side only) and relays its envelope and status code.
 * Non-envelope replies become 502; a network failure becomes 503.
 */
export async function proxyGet(path: string, fetchImpl: FetchLike = fetch): Promise<Response> {
  let upstream: Response;
  try {
    upstream = await fetchImpl(`${getApiBaseUrl()}${path}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
  } catch {
    return failure(503, "Backend unreachable");
  }
  const body: unknown = await upstream.json().catch(() => null);
  if (!isApiResponse(body)) {
    return failure(502, "Unexpected response from backend");
  }
  return Response.json(body, { status: upstream.status });
}
