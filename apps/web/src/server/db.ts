import "server-only";
import { createDb, type Database } from "@billbuddy/db";
import { env } from "./env";

// Reuse one client across dev hot reloads; otherwise every edit opens a new connection pool.
const globalForDb = globalThis as unknown as { billbuddyDb?: Database };

export const db = globalForDb.billbuddyDb ?? createDb(env.DATABASE_URL);

if (process.env.NODE_ENV !== "production") globalForDb.billbuddyDb = db;
