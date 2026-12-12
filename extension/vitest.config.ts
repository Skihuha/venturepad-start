import { defineConfig } from "vitest/config";

export default defineConfig({
  define: { __GEE_TEST__: "false" },
  test: { environment: "jsdom", include: ["tests/unit/**/*.test.ts"] },
});
