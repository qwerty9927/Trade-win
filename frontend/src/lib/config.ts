const DEFAULT_API_URL = "http://localhost:8000/api/v1";

/** Base URL of the FastAPI backend. Server-side only (not exposed to the browser). */
export function getApiBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.API_URL?.trim() || DEFAULT_API_URL;
  try {
    return new URL(raw).toString().replace(/\/$/, "");
  } catch {
    throw new Error(`API_URL is not a valid URL: "${raw}"`);
  }
}
