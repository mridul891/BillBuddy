import path from "node:path";
import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./test/test-env.ts";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "test/empty.ts"),
    },
  },
  test: {
    environment: "node",
    globalSetup: ["./test/global-setup.ts"],
    env: {
      DATABASE_URL: testDatabaseUrl(),
      BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-1234",
      BETTER_AUTH_URL: "http://localhost:3000",
      NODE_ENV: "test",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
    },
    // DB tests share one database; run files one at a time so truncation can't race.
    fileParallelism: false,
  },
});
