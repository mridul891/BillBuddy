import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type DbOptions = {
  /** Pool size. Serverless instances (Vercel) should keep this small. */
  max?: number;
};

/**
 * A transaction-mode pooler (Neon's `-pooler` host, PgBouncer) hands each transaction to any
 * server connection, so a statement prepared on one connection isn't there on the next.
 */
export function isPooledUrl(url: string): boolean {
  const u = new URL(url);
  return u.hostname.includes("-pooler") || u.searchParams.get("pgbouncer") === "true";
}

/** postgres.js settings for a URL. Pure, so the choices are unit-tested. */
export function connectionOptions(url: string, options: DbOptions = {}) {
  return {
    max: options.max ?? 10,
    // Prepared statements break behind a transaction pooler (see isPooledUrl).
    prepare: !isPooledUrl(url),
    // Close connections idle for 20 s. Neon's free plan suspends the database only when no
    // connection is open; a worker holding its pool forever would keep it awake all month.
    idle_timeout: 20,
    // Silence NOTICEs (e.g. "truncate cascades to table ...") that postgres.js prints by default.
    onnotice: () => {},
  };
}

/**
 * Create a Drizzle client. The URL is passed in (not read from env here) so each app
 * decides where config comes from and tests can point at their own database.
 */
export function createDb(url: string, options: DbOptions = {}) {
  const client = postgres(url, connectionOptions(url, options));
  return drizzle(client, { schema });
}

export type Database = ReturnType<typeof createDb>;
