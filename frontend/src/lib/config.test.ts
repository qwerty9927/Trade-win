import { describe, expect, it } from "vitest";

import { getApiBaseUrl } from "@/lib/config";

describe("getApiBaseUrl", () => {
  it("falls back to the local backend when API_URL is unset", () => {
    expect(getApiBaseUrl({} as NodeJS.ProcessEnv)).toBe("http://localhost:8000/api/v1");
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
