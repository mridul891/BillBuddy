import { and, eq, ne } from "drizzle-orm";
import type { Database } from "./client";
import { bills } from "./schema";

/**
 * Another bill in the workspace with the same seller GSTIN and invoice number (PRD F4).
 * Used by the worker after extraction and by the review form after an edit.
 */
export async function findDuplicateInvoice(
  db: Pick<Database, "select">,
  q: { workspaceId: string; vendorGstin: string | null; invoiceNo: string | null; excludeBillId: string },
): Promise<string | null> {
  if (!q.vendorGstin || !q.invoiceNo) return null;
  const [dup] = await db
    .select({ id: bills.id })
    .from(bills)
    .where(
      and(
        eq(bills.workspaceId, q.workspaceId),
        eq(bills.vendorGstin, q.vendorGstin),
        eq(bills.invoiceNo, q.invoiceNo),
        ne(bills.id, q.excludeBillId),
      ),
    )
    .limit(1);
  return dup?.id ?? null;
}

export const DUPLICATE_INVOICE_ISSUE = {
  code: "DUPLICATE_INVOICE",
  message: "Same seller GSTIN and invoice number as another bill",
} as const;
