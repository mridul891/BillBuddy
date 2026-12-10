import path from "node:path";

/** Same server as DATABASE_URL, but a separate `<db>_test` database so tests never touch dev data. */
export function testDatabaseUrl(): string {
  try {
    // Never overrides variables already set (CI sets DATABASE_URL directly).
    process.loadEnvFile(path.resolve(import.meta.dirname, "../../../.env"));
  } catch {
    // no root .env: rely on the real environment
  }
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL is not set (copy .env.example to .env, or set it in CI)");
  const url = new URL(base);
  if (!url.pathname.endsWith("_test")) url.pathname = `${url.pathname}_test`;
  return url.toString();
}
