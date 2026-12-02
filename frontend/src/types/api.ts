/** Mirrors backend app/schemas/common.py ApiResponse. */
export interface PageMeta {
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

export interface ApiResponse<T> {
  readonly success: boolean;
  readonly data: T | null;
  readonly error: string | null;
  readonly meta: PageMeta | null;
}

export interface HealthStatus {
  readonly status: "ok" | "degraded";
  readonly database: "up" | "down";
}
