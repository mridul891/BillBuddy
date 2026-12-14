import { ensureDatabase, runMigrations } from "@billbuddy/db/migrate";
import { testDatabaseUrl } from "./test-env";

// Create the test database if needed and bring it to the latest migration, once per test run.
export default async function setup() {
  const url = testDatabaseUrl();
  await ensureDatabase(url);
  await runMigrations(url);
}
