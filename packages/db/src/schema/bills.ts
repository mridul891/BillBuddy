import {
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { id, paise, timestamps } from "./columns";
import { files } from "./files";
import { workspaces } from "./workspaces";

export const billStatus = pgEnum("bill_status", ["processing", "needs_review", "ready", "failed"]);

/** One validation failure, produced by packages/core. */
export type ValidationIssue = { code: string; message: string; field?: string };

export const bills = pgTable(
  "bills",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    // One bill per file (makes "create bill" idempotent). NO ACTION (the default) blocks deleting a file
    // that still has a bill, but is checked at the end of the statement, so deleting a whole workspace
    // (cascade to files AND bills) still works. RESTRICT would be checked mid-cascade and fail.
    fileId: uuid("file_id")
      .notNull()
      .unique()
      .references(() => files.id),
    status: billStatus("status").notNull().default("processing"),
    /** Short reason when status = failed (no bill contents). */
    failureReason: text("failure_reason"),
    // Extracted fields are nullable: unknown until the worker has read the bill.
    vendorName: text("vendor_name"),
    vendorGstin: varchar("vendor_gstin", { length: 15 }),
    invoiceNo: text("invoice_no"),
    invoiceDate: date("invoice_date", { mode: "string" }),
    subtotal: paise("subtotal"),
    cgst: paise("cgst"),
    sgst: paise("sgst"),
    igst: paise("igst"),
    total: paise("total"),
    category: text("category"),
    /** Per-field confidence 0..1 from the model, e.g. { total: 0.98, vendorGstin: 0.62 }. */
    confidence: jsonb("confidence").$type<Record<string, number>>(),
    validationErrors: jsonb("validation_errors").$type<ValidationIssue[]>().notNull().default([]),
    ...timestamps(),
  },
  (t) => [
    index("bills_workspace_invoice_date_idx").on(t.workspaceId, t.invoiceDate),
    index("bills_workspace_status_idx").on(t.workspaceId, t.status),
    // Duplicate-invoice lookup. Not unique: a duplicate goes to review instead of failing the insert.
    index("bills_workspace_vendor_invoice_idx").on(t.workspaceId, t.vendorGstin, t.invoiceNo),
    // Fuzzy vendor search (needs pg_trgm).
    index("bills_vendor_name_trgm_idx").using("gin", t.vendorName.op("gin_trgm_ops")),
  ],
);

export const billItems = pgTable(
  "bill_items",
  {
    id: id(),
    // Denormalised so every tenant query filters on one column (and agent views can't leak via a join).
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    billId: uuid("bill_id")
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    lineNo: integer("line_no").notNull(),
    description: text("description").notNull(),
    hsn: varchar("hsn", { length: 8 }),
    /** Exact decimal (2.5 kg). Returned as a string by the driver; not money, so not paise. */
    qty: numeric("qty", { precision: 12, scale: 3 }),
    rate: paise("rate"),
    /** GST rate in basis points: 1800 = 18%. Integer keeps floats out of tax math. */
    gstRateBp: integer("gst_rate_bp"),
    amount: paise("amount"),
    ...timestamps(),
  },
  (t) => [
    index("bill_items_workspace_idx").on(t.workspaceId),
    index("bill_items_bill_idx").on(t.billId, t.lineNo),
  ],
);

export const corrections = pgTable(
  "corrections",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    billId: uuid("bill_id")
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    /** Field path, e.g. "total" or "items.2.amount". */
    field: text("field").notNull(),
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value"),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [
    index("corrections_workspace_idx").on(t.workspaceId),
    index("corrections_bill_idx").on(t.billId),
  ],
);
