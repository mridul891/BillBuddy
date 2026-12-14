import path from "node:path";
import type { StorageConfig } from "@billbuddy/storage";

function loadRootEnv() {
  try {
    // Never overrides variables already set (CI sets them directly).
    process.loadEnvFile(path.resolve(import.meta.dirname, "../../../.env"));
  } catch {
    // no root .env
  }
}

/**
 * Same server as DATABASE_URL, own `<db>_worker_test` database: turbo runs the web and worker
 * test suites at the same time, and each truncates its tables.
 */
export function workerTestDatabaseUrl(): string {
  loadRootEnv();
  const base = process.env.DATABASE_URL;
  if (!base)
    throw new Error("DATABASE_URL is not set (copy .env.example to .env, or set it in CI)");
  const url = new URL(base);
  url.pathname = `${url.pathname.replace(/_test$/, "")}_worker_test`;
  return url.toString();
}

export function workerTestRedisUrl(): string {
  loadRootEnv();
  return process.env.REDIS_URL ?? "redis://localhost:6379";
}

/** Local SeaweedFS with the dev-only keys from .env.example, and its own bucket. */
export function workerTestStorageConfig(): StorageConfig {
  loadRootEnv();
  return {
    endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
    region: process.env.S3_REGION ?? "auto",
    bucket: "bills-worker-test",
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "billbuddy",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "billbuddy-local-secret",
  };
}
