import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { id, timestamps } from "./columns";
import { workspaces } from "./workspaces";

export const jobKind = pgEnum("job_kind", ["process_upload", "extract_bill", "build_download"]);
export const jobStatus = pgEnum("job_status", ["queued", "active", "succeeded", "failed"]);

/**
 * Durable status of background work, one row per job, for the UI and for history.
 * Redis (BullMQ) holds the queue itself and evicts old jobs; this table is what
 * GET /api/jobs/:id reads, scoped by workspace like every other tenant table.
 * Its id is also the BullMQ job id.
 */
export const jobs = pgTable(
  "jobs",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    kind: jobKind("kind").notNull(),
    /** The file or bill the job works on. Null for jobs over many rows (a month's download). */
    subjectId: uuid("subject_id"),
    /** Small, non-sensitive input, e.g. { month: "2026-12" }. */
    input: jsonb("input").$type<Record<string, unknown>>().notNull().default({}),
    /** Small output, e.g. { key, count } for a download. */
    result: jsonb("result").$type<Record<string, unknown>>(),
    status: jobStatus("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    /** Short, fixed message we wrote ourselves. Never bill contents. */
    lastError: text("last_error"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    index("jobs_workspace_created_idx").on(t.workspaceId, t.createdAt),
    // One job of each kind per file/bill: a retried "create bill" request finds the existing job
    // instead of queueing a second one.
    uniqueIndex("jobs_kind_subject_uq")
      .on(t.kind, t.subjectId)
      .where(sql`${t.subjectId} is not null`),
  ],
);
