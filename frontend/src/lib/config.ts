const DEFAULT_API_URL = "http://localhost:8000/api/v1";
const DEFAULT_LIVE_URL = "ws://localhost:8000/api/v1/ws/markets";

/**
 * Base URL of the backend live-market WebSocket. Public (browser-side): the browser connects
 * directly because Next route handlers cannot proxy WebSockets.
 */
export function getLiveBaseUrl(raw: string | undefined = process.env.NEXT_PUBLIC_WS_URL): string {
  const value = raw?.trim() || DEFAULT_LIVE_URL;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`NEXT_PUBLIC_WS_URL is not a valid URL: "${value}"`);
  }
  if (url.protocol !== "ws:" && url.protocol !== "wss:") {
    throw new Error(`NEXT_PUBLIC_WS_URL must use ws:// or wss://: "${value}"`);
  }
  return url.toString().replace(/\/$/, "");
}

/** Base URL of the FastAPI backend. Server-side only (not exposed to the browser). */
export function getApiBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.API_URL?.trim() || DEFAULT_API_URL;
  try {
    return new URL(raw).toString().replace(/\/$/, "");
  } catch {
    throw new Error(`API_URL is not a valid URL: "${raw}"`);
  }
}
