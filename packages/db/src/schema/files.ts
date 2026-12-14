import { char, index, integer, pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./columns";
import { workspaces } from "./workspaces";

export const fileSource = pgEnum("file_source", ["web", "telegram", "email"]);

/**
 * pending: URL signed, bytes may not be in storage yet.
 * verified: worker checked size, magic bytes and hash against what was signed.
 * rejected: bytes didn't match (wrong type, size or hash). Kept, never deleted, like any bill file.
 */
export const fileStatus = pgEnum("file_status", ["pending", "verified", "rejected"]);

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
    status: fileStatus("status").notNull().default("pending"),
    /** Name the user picked. Shown in the UI and used for downloads; never part of the object key. */
    originalName: text("original_name"),
    ...timestamps(),
  },
  (t) => [
    // Leading workspace_id doubles as the tenant index.
    unique("files_workspace_sha256_uq").on(t.workspaceId, t.sha256),
    // The hourly sweep looks for old pending uploads.
    index("files_status_created_idx").on(t.status, t.createdAt),
  ],
);
