import { char, integer, pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./columns";
import { workspaces } from "./workspaces";

export const fileSource = pgEnum("file_source", ["web", "telegram", "email"]);

export const files = pgTable(
  "files",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Object key in R2 (SeaweedFS locally). */
    r2Key: text("r2_key").notNull().unique(),
    /** Hex SHA-256 of the file bytes. Same file twice in one workspace is rejected (and never re-billed to the LLM). */
    sha256: char("sha256", { length: 64 }).notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    source: fileSource("source").notNull(),
    ...timestamps(),
  },
  // Leading workspace_id doubles as the tenant index.
  (t) => [unique("files_workspace_sha256_uq").on(t.workspaceId, t.sha256)],
);
