import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    setupFiles: ["./src/tests/setup.js"],
    hookTimeout: 120000,
    testTimeout: 20000,
  },
});
