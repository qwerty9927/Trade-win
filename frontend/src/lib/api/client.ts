import { getApiBaseUrl } from "@/lib/config";
import type { ApiResponse, HealthStatus } from "@/lib/api/types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isApiResponse(value: unknown): value is ApiResponse<unknown> {
  return typeof value === "object" && value !== null && "success" in value;
}

type FetchLike = typeof fetch;

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  fetchImpl: FetchLike = fetch,
): Promise<ApiResponse<T>> {
  let response: Response;
  try {
    response = await fetchImpl(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init.headers },
    });
  } catch (cause) {
    throw new ApiError(`Backend unreachable: ${(cause as Error).message}`, 0);
  }

  if (response.status === 204) {
    return { success: true, data: null, error: null, meta: null };
  }

  const body: unknown = await response.json().catch(() => null);
  if (!isApiResponse(body)) {
    throw new ApiError(`Unexpected response from ${path}`, response.status);
  }
  if (!response.ok && response.status !== 503) {
    throw new ApiError(body.error ?? `Request failed (${response.status})`, response.status);
  }
  return body as ApiResponse<T>;
}

export function getHealth(fetchImpl?: FetchLike): Promise<ApiResponse<HealthStatus>> {
  return apiFetch<HealthStatus>("/health", { cache: "no-store" }, fetchImpl);
}
