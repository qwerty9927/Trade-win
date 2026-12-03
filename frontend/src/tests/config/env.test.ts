import { describe, expect, it } from "vitest";

import { getApiBaseUrl, getLiveBaseUrl } from "@/config/env";

describe("getApiBaseUrl", () => {
  it("throws when API_URL is unset or blank", () => {
    expect(() => getApiBaseUrl({} as NodeJS.ProcessEnv)).toThrow("API_URL is not set");
    const blank = { API_URL: "   " } as unknown as NodeJS.ProcessEnv;
    expect(() => getApiBaseUrl(blank)).toThrow("API_URL is not set");
  });

  it("strips a trailing slash from API_URL", () => {
    const env = { API_URL: "http://backend:8000/api/v1/" } as unknown as NodeJS.ProcessEnv;
    expect(getApiBaseUrl(env)).toBe("http://backend:8000/api/v1");
  });

  it("throws a clear error for an invalid URL", () => {
    const env = { API_URL: "not a url" } as unknown as NodeJS.ProcessEnv;
    expect(() => getApiBaseUrl(env)).toThrow('API_URL is not a valid URL: "not a url"');
  });
});

describe("getLiveBaseUrl", () => {
  it("throws when NEXT_PUBLIC_WS_URL is unset or blank", () => {
    expect(() => getLiveBaseUrl(undefined)).toThrow("NEXT_PUBLIC_WS_URL is not set");
    expect(() => getLiveBaseUrl("  ")).toThrow("NEXT_PUBLIC_WS_URL is not set");
  });

  it("strips a trailing slash", () => {
    expect(getLiveBaseUrl("wss://api.example.com/ws/")).toBe("wss://api.example.com/ws");
  });

  it("rejects invalid or non-WebSocket URLs", () => {
    expect(() => getLiveBaseUrl("nope")).toThrow("not a valid URL");
    expect(() => getLiveBaseUrl("https://api.example.com")).toThrow("ws:// or wss://");
  });
});
