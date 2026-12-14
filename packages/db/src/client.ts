import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Create a Drizzle client. The URL is passed in (not read from env here) so each app
 * decides where config comes from and tests can point at their own database.
 */
export function createDb(url: string, options: { max?: number } = {}) {
  // onnotice: silence NOTICEs (e.g. "truncate cascades to table ...") that postgres.js prints by default.
  const client = postgres(url, { max: options.max ?? 10, onnotice: () => {} });
  return drizzle(client, { schema });
}

export type Database = ReturnType<typeof createDb>;
