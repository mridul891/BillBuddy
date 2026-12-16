import "server-only";
import {
  billEditSchema,
  billListQuerySchema,
  ConflictError,
  diffBill,
  indiaToday,
  lowConfidenceFields,
  monthRange,
  NotFoundError,
  normalizeEdit,
  reviewedStatus,
  validateBill,
  ValidationError,
  type BillListQuery,
  type BillValues,
  type ExtractionConfidence,
  type NormalizedItem,
} from "@billbuddy/core";
import {
  billItems,
  bills,
  corrections,
  DUPLICATE_INVOICE_ISSUE,
  files,
  findDuplicateInvoice,
  workspaces,
} from "@billbuddy/db";
import { and, asc, desc, eq, gte, ilike, lt, ne, sql } from "drizzle-orm";
import type { UploadDeps } from "./uploads";

type Deps = Pick<UploadDeps, "db" | "storage">;
type Db = UploadDeps["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const PAGE_SIZE = 50;

/** Bill columns the review screen and the edit compare need. */
const billColumns = {
  id: bills.id,
  status: bills.status,
  failureReason: bills.failureReason,
  vendorName: bills.vendorName,
  vendorGstin: bills.vendorGstin,
  invoiceNo: bills.invoiceNo,
  invoiceDate: bills.invoiceDate,
  subtotal: bills.subtotal,
  cgst: bills.cgst,
  sgst: bills.sgst,
  igst: bills.igst,
  total: bills.total,
  category: bills.category,
  confidence: bills.confidence,
  validationErrors: bills.validationErrors,
  createdAt: bills.createdAt,
  updatedAt: bills.updatedAt,
};

type BillRowDb = {
  vendorName: string | null;
  vendorGstin: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  subtotal: number | null;
  cgst: number | null;
  sgst: number | null;
  igst: number | null;
  total: number | null;
  category: string | null;
};
type ItemRowDb = Omit<NormalizedItem, "qty"> & { qty: string | null };

function valuesFromRows(b: BillRowDb, items: ItemRowDb[]): BillValues {
  return {
    vendorName: b.vendorName,
    vendorGstin: b.vendorGstin,
    invoiceNo: b.invoiceNo,
    invoiceDate: b.invoiceDate,
    subtotal: b.subtotal,
    cgst: b.cgst,
    sgst: b.sgst,
    igst: b.igst,
    total: b.total,
    category: (b.category ?? "other") as BillValues["category"],
    items: items.map((i) => ({
      lineNo: i.lineNo,
      description: i.description,
      hsn: i.hsn,
      qty: i.qty,
      rate: i.rate,
      gstRateBp: i.gstRateBp,
      amount: i.amount,
    })),
  };
}

const itemColumns = {
  lineNo: billItems.lineNo,
  description: billItems.description,
  hsn: billItems.hsn,
  qty: billItems.qty,
  rate: billItems.rate,
  gstRateBp: billItems.gstRateBp,
  amount: billItems.amount,
};

function loadItems(db: Db | Tx, workspaceId: string, billId: string) {
  return db
    .select(itemColumns)
    .from(billItems)
    .where(and(eq(billItems.billId, billId), eq(billItems.workspaceId, workspaceId)))
    .orderBy(asc(billItems.lineNo));
}

const fullConfidence = (c: Record<string, number> | null): ExtractionConfidence => ({
  vendorName: c?.vendorName ?? 1,
  vendorGstin: c?.vendorGstin ?? 1,
  invoiceNo: c?.invoiceNo ?? 1,
  invoiceDate: c?.invoiceDate ?? 1,
  total: c?.total ?? 1,
  taxes: c?.taxes ?? 1,
});

/** One bill for the review screen: values, items, what failed, what the model was unsure of, the file. */
export async function getBill({ db, storage }: Deps, workspaceId: string, billId: string) {
  const [row] = await db
    .select({
      ...billColumns,
      fileMime: files.mime,
      fileName: files.originalName,
      fileStatus: files.status,
      r2Key: files.r2Key,
    })
    .from(bills)
    .innerJoin(files, eq(files.id, bills.fileId))
    .where(and(eq(bills.id, billId), eq(bills.workspaceId, workspaceId)));
  if (!row) throw new NotFoundError("Bill not found");

  const items = await loadItems(db, workspaceId, billId);
  const values = valuesFromRows(row, items);
  // Only a bill waiting for review highlights the model's doubts; after a person saves, they're settled.
  const lowConfidence =
    row.status === "needs_review"
      ? lowConfidenceFields({ ...values, confidence: fullConfidence(row.confidence) })
      : [];

  const [next] = await db
    .select({ id: bills.id })
    .from(bills)
    .where(
      and(eq(bills.workspaceId, workspaceId), eq(bills.status, "needs_review"), ne(bills.id, billId)),
    )
    .orderBy(asc(bills.createdAt))
    .limit(1);

  return {
    bill: {
      id: row.id,
      status: row.status,
      failureReason: row.failureReason,
      ...values,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    },
    issues: row.validationErrors,
    lowConfidence,
    file: {
      name: row.fileName,
      mime: row.fileMime,
      // Inline (no attachment header) so the review screen can show it; 5 minutes, like every link.
      url: row.fileStatus === "pending" ? null : await storage.presignGet(row.r2Key),
    },
    nextReviewId: next?.id ?? null,
  };
}
export type BillDetail = Awaited<ReturnType<typeof getBill>>;

/**
 * Save a person's review. Same parsing and GST checks as extraction; every changed field becomes a
 * `corrections` row (who, old, new). Refuses a bill the worker is still reading, and an edit made
 * from a stale copy (someone saved after this form loaded).
 */
export async function updateBill(
  deps: Deps,
  ctx: { workspaceId: string; userId: string },
  billId: string,
  body: unknown,
) {
  const edit = billEditSchema.parse(body);
  const { bill: next, fieldErrors } = normalizeEdit(edit);
  if (fieldErrors.length) {
    throw new ValidationError(
      "Check the highlighted fields",
      fieldErrors.map((e) => ({ field: e.field ?? "", message: e.message })),
    );
  }

  const saved = await deps.db.transaction(async (tx) => {
    const [cur] = await tx
      .select({ ...billColumns, stateCode: workspaces.stateCode })
      .from(bills)
      .innerJoin(workspaces, eq(workspaces.id, bills.workspaceId))
      .where(and(eq(bills.id, billId), eq(bills.workspaceId, ctx.workspaceId)))
      .for("update", { of: bills });
    if (!cur) throw new NotFoundError("Bill not found");
    if (cur.status === "processing") {
      throw new ConflictError("This bill is still being read. Try again in a moment.");
    }
    if (cur.updatedAt.getTime() !== new Date(edit.expectedUpdatedAt).getTime()) {
      throw new ConflictError("This bill changed after you opened it. Reload to see the latest.");
    }

    const before = valuesFromRows(cur, await loadItems(tx, ctx.workspaceId, billId));
    const issues = validateBill(next, {
      workspaceStateCode: cur.stateCode,
      today: indiaToday(new Date()),
    });
    const dup = await findDuplicateInvoice(tx, {
      workspaceId: ctx.workspaceId,
      vendorGstin: next.vendorGstin,
      invoiceNo: next.invoiceNo,
      excludeBillId: billId,
    });
    if (dup) issues.push({ ...DUPLICATE_INVOICE_ISSUE });

    const status = reviewedStatus(issues, edit.acceptAsPrinted);
    const changes = diffBill(before, next);
    if (edit.acceptAsPrinted && issues.length > 0) {
      // The override is part of the audit trail: who accepted which failing checks.
      changes.push({
        field: "acceptedAsPrinted",
        oldValue: cur.status,
        newValue: issues.map((i) => i.code),
      });
    }
    if (changes.length) {
      await tx.insert(corrections).values(
        changes.map((c) => ({
          workspaceId: ctx.workspaceId,
          billId,
          field: c.field,
          oldValue: c.oldValue,
          newValue: c.newValue,
          userId: ctx.userId,
        })),
      );
    }

    await tx
      .update(bills)
      .set({
        vendorName: next.vendorName,
        vendorGstin: next.vendorGstin,
        invoiceNo: next.invoiceNo,
        invoiceDate: next.invoiceDate,
        subtotal: next.subtotal,
        cgst: next.cgst,
        sgst: next.sgst,
        igst: next.igst,
        total: next.total,
        category: next.category,
        // A person checked every field.
        confidence: next.confidence,
        validationErrors: issues,
        status,
        failureReason: null,
        updatedAt: new Date(),
      })
      .where(and(eq(bills.id, billId), eq(bills.workspaceId, ctx.workspaceId)));
    await tx.delete(billItems).where(and(eq(billItems.billId, billId), eq(billItems.workspaceId, ctx.workspaceId)));
    if (next.items.length) {
      await tx.insert(billItems).values(
        next.items.map((it) => ({ workspaceId: ctx.workspaceId, billId, ...it })),
      );
    }
    return { status, issues, changes: changes.length };
  });

  return { saved, ...(await getBill(deps, ctx.workspaceId, billId)) };
}

/** Escape LIKE wildcards in user text, so "50%" searches for the characters, not a pattern. */
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

type Cursor = { t: string; id: string };
const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify(c)).toString("base64url");
function decodeCursor(raw: string): Cursor {
  try {
    const c = JSON.parse(Buffer.from(raw, "base64url").toString()) as Cursor;
    if (typeof c.t === "string" && typeof c.id === "string") return c;
  } catch {
    // fall through
  }
  throw new ValidationError("Invalid cursor");
}

/**
 * The bills list with filters. Month means the invoice month, or the upload month (India time)
 * for bills not read yet. Newest first, keyset-paged on (created_at, id).
 */
export async function listBills(
  { db }: Pick<Deps, "db">,
  workspaceId: string,
  rawQuery: Partial<Record<keyof BillListQuery, string>> = {},
) {
  // Empty values ("?status=") mean "no filter".
  const query = billListQuerySchema.parse(
    Object.fromEntries(Object.entries(rawQuery).filter(([, v]) => v !== "" && v !== undefined)),
  );
  const conds = [eq(bills.workspaceId, workspaceId)];
  if (query.status) conds.push(eq(bills.status, query.status));
  if (query.category) conds.push(eq(bills.category, query.category));
  if (query.q) conds.push(ilike(bills.vendorName, `%${likeEscape(query.q)}%`));
  if (query.month) {
    const { start, end } = monthRange(query.month);
    const day = sql`coalesce(${bills.invoiceDate}, (${bills.createdAt} at time zone 'Asia/Kolkata')::date)`;
    conds.push(gte(day, start.toISOString().slice(0, 10)), lt(day, end.toISOString().slice(0, 10)));
  }
  if (query.cursor) {
    const c = decodeCursor(query.cursor);
    // Compare against the exact stored timestamp (text keeps microseconds that a JS Date drops).
    conds.push(sql`(${bills.createdAt}, ${bills.id}) < (${c.t}::timestamptz, ${c.id}::uuid)`);
  }

  const rows = await db
    .select({
      id: bills.id,
      status: bills.status,
      failureReason: bills.failureReason,
      vendorName: bills.vendorName,
      invoiceDate: bills.invoiceDate,
      category: bills.category,
      total: bills.total,
      createdAt: bills.createdAt,
      createdAtText: sql<string>`${bills.createdAt}::text`,
      fileId: files.id,
      fileName: files.originalName,
      mime: files.mime,
    })
    .from(bills)
    .innerJoin(files, eq(files.id, bills.fileId))
    .where(and(...conds))
    .orderBy(desc(bills.createdAt), desc(bills.id))
    .limit(PAGE_SIZE + 1);

  const page = rows.slice(0, PAGE_SIZE);
  const last = page.at(-1);
  const [counts] = await db
    .select({ needsReview: sql<number>`count(*)::int` })
    .from(bills)
    .where(and(eq(bills.workspaceId, workspaceId), eq(bills.status, "needs_review")));

  return {
    bills: page.map(({ createdAtText, ...r }) => {
      void createdAtText;
      return r;
    }),
    nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor({ t: last.createdAtText, id: last.id }) : null,
    needsReview: counts?.needsReview ?? 0,
  };
}
