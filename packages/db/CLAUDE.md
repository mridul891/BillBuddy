# packages/db (Drizzle + Postgres)

- Package name: `@billbuddy/db`. Schema in `src/schema/`, migrations generated into `drizzle/`.
- Never edit an existing migration. Change the schema, then `bun --filter @billbuddy/db db:generate`. Use the /db-change skill.
- Money columns: `bigint` paise (`mode: "number"`). Tenant tables have `workspace_id` + index.
- Extensions: `vector`, `pg_trgm` (created in the first migration).
- Agent views `v_bills`, `v_bill_items` + role `agent_ro` with SELECT on those views only.
