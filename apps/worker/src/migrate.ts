import { runMigrations } from "@billbuddy/db/migrate";
import { z } from "zod";
import { logger } from "./logger";

// Railway runs this as the pre-deploy command (railway.json), before the new worker starts,
// so the schema is always ahead of the code that uses it. A failure stops the deploy and the
// old worker keeps running. Use the direct (non-pooler) URL: DDL and drizzle's migration
// lock want one real session.
const { DATABASE_URL } = z.object({ DATABASE_URL: z.url() }).parse(process.env);

try {
  await runMigrations(DATABASE_URL);
  logger.info("migrations applied");
} catch (err) {
  logger.error({ err: err instanceof Error ? err.message : String(err) }, "migrations failed");
  process.exit(1);
}
