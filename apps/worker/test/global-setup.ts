import { ensureDatabase, runMigrations } from "@billbuddy/db/migrate";
import { workerTestDatabaseUrl } from "./test-env";

export default async function setup() {
  const url = workerTestDatabaseUrl();
  await ensureDatabase(url);
  await runMigrations(url);
}
