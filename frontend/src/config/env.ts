/**
 * Base URL of the backend live-market WebSocket. Public (browser-side): the browser connects
 * directly because Next route handlers cannot proxy WebSockets.
 */
export function getLiveBaseUrl(raw: string | undefined = process.env.NEXT_PUBLIC_WS_URL): string {
  const value = requireValue("NEXT_PUBLIC_WS_URL", raw);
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
  const raw = requireValue("API_URL", env.API_URL);
  try {
    return new URL(raw).toString().replace(/\/$/, "");
  } catch {
    throw new Error(`API_URL is not a valid URL: "${raw}"`);
  }
}

/** Returns the trimmed value, or throws when the variable is missing or blank (no defaults). */
function requireValue(name: string, raw: string | undefined): string {
  const value = raw?.trim();
  if (!value) {
    throw new Error(`${name} is not set; add it to frontend/.env (see .env.example)`);
  }
  return value;
}
