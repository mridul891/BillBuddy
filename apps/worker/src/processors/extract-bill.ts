import { bills } from "@billbuddy/db";
import { payloadSchemas, QUEUES, type Payload } from "@billbuddy/queue";
import type { Job } from "bullmq";
import { and, eq } from "drizzle-orm";
import type { Deps } from "../deps";
import { logger } from "../logger";
import { PermanentJobError, tracked } from "../tracking";
import { failBill } from "./fail-bill";

type ExtractBillJob = Payload<typeof QUEUES.extractBill>;

/**
 * Stub until the extraction task (PRD Week 1, next item). The real version will: check the
 * spend cap, read the file from storage, call @billbuddy/ai, write extraction_runs, validate.
 * Already idempotent: a bill that has left `processing` is not touched again.
 */
export function createExtractBill(deps: Deps) {
  const { db } = deps;

  async function run(job: Job<ExtractBillJob>) {
    const { workspaceId, billId } = payloadSchemas[QUEUES.extractBill].parse(job.data);
    const [bill] = await db
      .select({ status: bills.status })
      .from(bills)
      .where(and(eq(bills.id, billId), eq(bills.workspaceId, workspaceId)));
    if (!bill) throw new PermanentJobError("Bill not found");
    if (bill.status !== "processing") return { skipped: true };
    logger.info({ jobId: job.id, billId }, "extract-bill received (stub)");
    return { skipped: false };
  }

  return tracked<ExtractBillJob, { skipped: boolean }>(deps, run, (job, reason) =>
    failBill(deps, job.data.workspaceId, job.data.billId, reason),
  );
}
