import type {
  ChartDrawing,
  CreateDrawingPayload,
  UpdateDrawingPayload,
} from "@/features/drawings/types/drawing";
import { isApiResponse } from "@/lib/api/backendClient";
import { MarketRequestError } from "@/lib/api/browserClient";

type FetchLike = typeof fetch;

const enc = encodeURIComponent;

async function sendDrawingRequest<T>(
  url: string,
  init: RequestInit,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      ...init,
      headers: { Accept: "application/json", ...init.headers },
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new MarketRequestError("Network error", 0);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const body: unknown = await response.json().catch(() => null);
  if (!isApiResponse(body)) {
    throw new MarketRequestError(`Unexpected response (${response.status})`, response.status);
  }
  if (!response.ok || !body.success || body.data === null) {
    throw new MarketRequestError(body.error ?? `Request failed (${response.status})`, response.status);
  }
  return body.data as T;
}

export function fetchDrawings(
  productId: string,
  interval?: string | null,
  signal?: AbortSignal,
  fetchImpl?: FetchLike,
): Promise<ChartDrawing[]> {
  const params = new URLSearchParams({ product_id: productId });
  if (interval) params.set("interval", interval);
  return sendDrawingRequest<ChartDrawing[]>(
    `/api/drawings?${params.toString()}`,
    { method: "GET", signal },
    fetchImpl,
  );
}

export function createDrawing(
  payload: CreateDrawingPayload,
  fetchImpl?: FetchLike,
): Promise<ChartDrawing> {
  return sendDrawingRequest<ChartDrawing>(
    "/api/drawings",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    fetchImpl,
  );
}

export function updateDrawing(
  drawingId: string,
  payload: UpdateDrawingPayload,
  fetchImpl?: FetchLike,
): Promise<ChartDrawing> {
  return sendDrawingRequest<ChartDrawing>(
    `/api/drawings/${enc(drawingId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    fetchImpl,
  );
}

export function deleteDrawing(drawingId: string, fetchImpl?: FetchLike): Promise<void> {
  return sendDrawingRequest<void>(
    `/api/drawings/${enc(drawingId)}`,
    { method: "DELETE" },
    fetchImpl,
  );
}

export function clearDrawings(
  productId: string,
  fetchImpl?: FetchLike,
): Promise<{ deleted: number }> {
  return sendDrawingRequest<{ deleted: number }>(
    `/api/drawings?product_id=${enc(productId)}`,
    { method: "DELETE" },
    fetchImpl,
  );
}

export function setDrawingsVisibility(
  productId: string,
  visible: boolean,
  fetchImpl?: FetchLike,
): Promise<{ updated: number; visible: boolean }> {
  return sendDrawingRequest<{ updated: number; visible: boolean }>(
    `/api/drawings?product_id=${enc(productId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visible }),
    },
    fetchImpl,
  );
}
