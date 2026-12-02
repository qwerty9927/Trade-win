import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/tests/**/*.test.ts"],
    // Config has no defaults; tests pin the backend URL instead of reading a local .env.
    env: { API_URL: "http://localhost:8000/api/v1" },
    coverage: {
      provider: "v8",
      include: [
        "src/lib/**/*.ts",
        "src/config/**/*.ts",
        "src/features/*/services/**/*.ts",
        "src/features/*/utils/**/*.ts",
      ],
      exclude: ["src/**/*.test.ts"],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
