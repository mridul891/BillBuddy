import path from "node:path";
import type { StorageConfig } from "../src";

/**
 * Local SeaweedFS (docker compose) with the dev-only keys from .env.example, and a separate
 * test bucket so tests never touch dev uploads. CI sets the same values.
 */
export function testStorageConfig(bucket = "bills-test"): StorageConfig {
  try {
    process.loadEnvFile(path.resolve(import.meta.dirname, "../../../.env"));
  } catch {
    // no root .env
  }
  return {
    endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
    region: process.env.S3_REGION ?? "auto",
    bucket,
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "billbuddy",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "billbuddy-local-secret",
  };
}
