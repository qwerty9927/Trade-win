import { getApiBaseUrl } from "@/config/env";
import { isApiResponse } from "@/lib/api/backendClient";

type FetchLike = typeof fetch;

/** Server → backend calls give up after this, so a stalled backend can't hang the page. */
export const BACKEND_TIMEOUT_MS = 15_000;

/** A `{success:false}` envelope response, matching the backend's error shape. */
export function failure(status: number, error: string): Response {
  return Response.json({ success: false, data: null, error, meta: null }, { status });
}

/**
 * Forwards a request to the backend (server-side only) and relays its envelope and status code.
 * 204 replies pass through empty; non-envelope replies become 502; network failures become 503.
 */
export async function proxyRequest(
  path: string,
  init: RequestInit = {},
  fetchImpl: FetchLike = fetch,
): Promise<Response> {
  let upstream: Response;
  try {
    upstream = await fetchImpl(`${getApiBaseUrl()}${path}`, {
      ...init,
      cache: "no-store",
      headers: { Accept: "application/json", ...init.headers },
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
  } catch {
    return failure(503, "Backend unreachable");
  }
  if (upstream.status === 204) {
    return new Response(null, { status: 204 });
  }
  const body: unknown = await upstream.json().catch(() => null);
  if (!isApiResponse(body)) {
    return failure(502, "Unexpected response from backend");
  }
  return Response.json(body, { status: upstream.status });
}

/**
 * Forwards a GET to the backend (server-side only) and relays its envelope and status code.
 * Non-envelope replies become 502; a network failure becomes 503.
 */
export function proxyGet(path: string, fetchImpl: FetchLike = fetch): Promise<Response> {
  return proxyRequest(path, { method: "GET" }, fetchImpl);
}

/**
 * Validates that the request body is JSON and forwards it to the backend with `method`.
 * Malformed JSON returns 400 before contacting the backend.
 */
export async function proxyJson(
  path: string,
  method: "POST" | "PATCH",
  request: Request,
  fetchImpl: FetchLike = fetch,
): Promise<Response> {
  let rawBody: string;
  try {
    rawBody = await request.text();
    JSON.parse(rawBody);
  } catch {
    return failure(400, "Invalid JSON payload");
  }
  return proxyRequest(
    path,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: rawBody,
    },
    fetchImpl,
  );
}
