import { bigint, index, integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { bills } from "./bills";
import { id, timestamps } from "./columns";
import { workspaces } from "./workspaces";

/** One row per LLM call, success or failure. Feeds cost tracking, the spend cap and evals. */
export const extractionRuns = pgTable(
  "extraction_runs",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    billId: uuid("bill_id")
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    /**
     * Cost in millipaise (1/1000 paise). A cheap vision call costs ~3 paise, so whole paise would
     * round away ~15% per call and the daily spend cap would drift. Divide by 1000 for paise.
     */
    costMillipaise: bigint("cost_millipaise", { mode: "number" }).notNull().default(0),
    latencyMs: integer("latency_ms"),
    rawOutput: jsonb("raw_output"),
    /** Short error message on failure (never bill contents). */
    error: text("error"),
    ...timestamps(),
  },
  (t) => [
    // Daily spend per workspace: SUM(cost) WHERE workspace_id = $1 AND created_at >= today.
    index("extraction_runs_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("extraction_runs_bill_idx").on(t.billId),
  ],
);
