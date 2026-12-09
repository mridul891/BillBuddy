---
name: db-change
description: Make a database schema change safely with Drizzle - schema edit, generated migration, review of the SQL.
argument-hint: "[what to change]"
disable-model-invocation: true
---

Database change requested: $ARGUMENTS

1. Edit the schema in `packages/db/src/schema/`. Follow the rules: money columns are `bigint` paise, every tenant table has `workspace_id` with an index, timestamps `created_at`/`updated_at`.
2. Run `bun --filter @billbuddy/db db:generate`.
3. Show me the generated SQL and point out anything risky: dropped columns, NOT NULL on existing tables without a default, renamed columns that Drizzle treated as drop + add, missing indexes.
4. If agent views (`v_bills`, `v_bill_items`) depend on changed columns, update them in the same migration and keep them free of sensitive columns.
5. Wait for my OK, then run `bun --filter @billbuddy/db db:migrate` against the local database only.
