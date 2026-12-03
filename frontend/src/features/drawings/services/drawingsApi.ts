import type {
  ChartDrawing,
  CreateDrawingPayload,
  UpdateDrawingPayload,
} from "@/features/drawings/types/drawing";
import { isApiResponse } from "@/lib/api/backendClient";
import { MarketRequestError } from "@/lib/api/browserClient";
import type { PageMeta } from "@/types/api";

type FetchLike = typeof fetch;

interface DrawingEnvelope<T> {
  readonly data: T;
  readonly meta: PageMeta | null;
}

const enc = encodeURIComponent;

/** Safety cap so a misbehaving backend can never make the list load loop forever. */
const MAX_DRAWING_PAGES = 100;

async function sendDrawingRequest<T>(
  url: string,
  init: RequestInit,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  const { data } = await sendDrawingEnvelope<T>(url, init, fetchImpl);
  return data;
}

async function sendDrawingEnvelope<T>(
  url: string,
  init: RequestInit,
  fetchImpl: FetchLike = fetch,
): Promise<DrawingEnvelope<T>> {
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
    return { data: undefined as T, meta: null };
  }

  const body: unknown = await response.json().catch(() => null);
  if (!isApiResponse(body)) {
    throw new MarketRequestError(`Unexpected response (${response.status})`, response.status);
  }
  if (!response.ok || !body.success || body.data === null) {
    throw new MarketRequestError(body.error ?? `Request failed (${response.status})`, response.status);
  }
  return { data: body.data as T, meta: body.meta };
}

/**
 * Loads every drawing of `productId`, following pages until `meta.total` is reached,
 * so the list always covers the same drawings as the bulk show/hide and clear endpoints.
 */
export async function fetchDrawings(
  productId: string,
  interval?: string | null,
  signal?: AbortSignal,
  fetchImpl?: FetchLike,
): Promise<ChartDrawing[]> {
  const collected: ChartDrawing[][] = [];
  let loaded = 0;

  for (let page = 1; page <= MAX_DRAWING_PAGES; page += 1) {
    const { data, meta } = await sendDrawingEnvelope<ChartDrawing[]>(
      drawingsPageUrl(productId, interval, page),
      { method: "GET", signal },
      fetchImpl,
    );
    collected.push(data);
    loaded += data.length;
    if (data.length === 0 || meta === null || loaded >= meta.total) break;
  }
  return collected.flat();
}

function drawingsPageUrl(
  productId: string,
  interval: string | null | undefined,
  page: number,
): string {
  const params = new URLSearchParams({ product_id: productId });
  if (interval) params.set("interval", interval);
  if (page > 1) params.set("page", String(page));
  return `/api/drawings?${params.toString()}`;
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
