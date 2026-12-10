import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

// Separate entry point (@billbuddy/db/migrate) so app bundles never pull in the migrator.

const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, "../drizzle");

/** Create the database named in `url` if it doesn't exist (connects to the `postgres` db to do it). */
export async function ensureDatabase(url: string): Promise<void> {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const sql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  try {
    const [exists] = await sql`select 1 from pg_database where datname = ${name}`;
    // sql(name) quotes it as an identifier, so the name can't inject SQL.
    if (!exists) await sql`create database ${sql(name)}`;
  } finally {
    await sql.end();
  }
}

/** Apply all pending migrations from packages/db/drizzle. */
export async function runMigrations(url: string): Promise<void> {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await client.end();
  }
}
