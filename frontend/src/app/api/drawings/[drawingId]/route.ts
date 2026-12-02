import { connection } from "next/server";

import { failure, proxyGet, proxyRequest } from "@/lib/api/proxy";

const VALID_ID = /^[a-zA-Z0-9_-]{1,64}$/;

function parseDrawingId(raw: string): string | null {
  const trimmed = raw.trim();
  return VALID_ID.test(trimmed) ? trimmed : null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ drawingId: string }> },
): Promise<Response> {
  await connection();
  const drawingId = parseDrawingId((await params).drawingId);
  if (!drawingId) return failure(422, "drawing_id: invalid");
  return proxyGet(`/drawings/${encodeURIComponent(drawingId)}`);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ drawingId: string }> },
): Promise<Response> {
  await connection();
  const drawingId = parseDrawingId((await params).drawingId);
  if (!drawingId) return failure(422, "drawing_id: invalid");
  let rawBody: string;
  try {
    rawBody = await request.text();
    JSON.parse(rawBody);
  } catch {
    return failure(400, "Invalid JSON payload");
  }
  return proxyRequest(`/drawings/${encodeURIComponent(drawingId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: rawBody,
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ drawingId: string }> },
): Promise<Response> {
  await connection();
  const drawingId = parseDrawingId((await params).drawingId);
  if (!drawingId) return failure(422, "drawing_id: invalid");
  return proxyRequest(`/drawings/${encodeURIComponent(drawingId)}`, {
    method: "DELETE",
  });
}
