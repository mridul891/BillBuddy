import { bills } from "@billbuddy/db";
import { and, eq } from "drizzle-orm";
import type { Deps } from "../deps";

/**
 * Final-failure hook: the bill shows "failed" with a short reason. The file is never deleted,
 * so the user can retry or the bill can be re-processed later (PRD: never lose the file).
 * Only a bill still processing is touched, so a late failure can't undo a finished bill.
 */
export async function failBill(
  { db }: Pick<Deps, "db">,
  workspaceId: string,
  billId: string,
  reason: string,
) {
  await db
    .update(bills)
    .set({ status: "failed", failureReason: reason })
    .where(
      and(eq(bills.id, billId), eq(bills.workspaceId, workspaceId), eq(bills.status, "processing")),
    );
}
