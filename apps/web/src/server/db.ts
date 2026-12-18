import "server-only";
import { createDb, type Database } from "@billbuddy/db";
import { env } from "./env";

// Reuse one client across dev hot reloads; otherwise every edit opens a new connection pool.
const globalForDb = globalThis as unknown as { billbuddyDb?: Database };

// On Vercel each function instance gets its own pool and many instances can run at once, so
// keep it small; Neon's pooler (the `-pooler` URL) multiplexes them onto few real connections.
export const db =
  globalForDb.billbuddyDb ?? createDb(env.DATABASE_URL, { max: process.env.VERCEL ? 3 : 10 });

if (process.env.NODE_ENV !== "production") globalForDb.billbuddyDb = db;
