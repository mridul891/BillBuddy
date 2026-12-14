import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./test/global-setup.ts"],
    env: { LOG_LEVEL: "silent" },
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
