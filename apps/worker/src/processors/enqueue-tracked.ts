import { jobs } from "@billbuddy/db";
import { QUEUES, type Payload } from "@billbuddy/queue";
import { and, eq } from "drizzle-orm";
import type { Deps } from "../deps";

/**
 * Create (or find) the jobs row for extracting this bill, then enqueue it with that row's id.
 * Both steps are idempotent: the row is unique per (kind, bill) and BullMQ ignores a repeated job id,
 * so a retried process-upload never queues a second extraction.
 */
export async function enqueueExtract(
  { db, producer }: Pick<Deps, "db" | "producer">,
  workspaceId: string,
  billId: string,
) {
  await db
    .insert(jobs)
    .values({ workspaceId, kind: "extract_bill", subjectId: billId })
    .onConflictDoNothing();
  const [row] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.kind, "extract_bill"), eq(jobs.subjectId, billId)));
  if (!row) throw new Error("extract job row missing after insert");
  const payload: Payload<typeof QUEUES.extractBill> = { jobRowId: row.id, workspaceId, billId };
  await producer.enqueue(QUEUES.extractBill, payload);
  return row.id;
}
