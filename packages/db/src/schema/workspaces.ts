import { char, index, pgEnum, pgTable, text, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { id, paise, timestamps } from "./columns";

export const memberRole = pgEnum("member_role", ["owner", "ca_viewer"]);

export const workspaces = pgTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  /** The business's own GSTIN (15 chars), if registered. Decides intra- vs inter-state tax. */
  gstin: varchar("gstin", { length: 15 }),
  /** 2-digit GST state code, e.g. "27" for Maharashtra. */
  stateCode: char("state_code", { length: 2 }),
  /** Daily LLM spend cap. Default Rs 50. */
  dailyLlmBudgetPaise: paise("daily_llm_budget_paise").notNull().default(5_000),
  ...timestamps(),
});

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull(),
    ...timestamps(),
  },
  (t) => [
    // Also serves as the workspace_id index (leading column).
    unique("workspace_members_workspace_user_uq").on(t.workspaceId, t.userId),
    index("workspace_members_user_idx").on(t.userId),
  ],
);
