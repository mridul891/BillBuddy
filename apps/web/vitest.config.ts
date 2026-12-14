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
      // Local SeaweedFS with the dev-only keys from .env.example, own bucket. Route tests here
      // never enqueue through the real producer, so they can't reach a running dev worker.
      S3_ENDPOINT: process.env.S3_ENDPOINT ?? "http://localhost:9000",
      S3_REGION: "auto",
      S3_BUCKET: "bills-web-test",
      S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID ?? "billbuddy",
      S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY ?? "billbuddy-local-secret",
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
    },
    // DB tests share one database; run files one at a time so truncation can't race.
    fileParallelism: false,
  },
});
