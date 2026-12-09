import type { Job } from "bullmq";
import { logger } from "../logger";

export type ExtractBillJob = { billId: string; workspaceId: string };

/**
 * Stub. The real version (extraction task) will: load the bill, no-op if already
 * processed (idempotency), check the spend cap, call @billbuddy/ai, write extraction_runs.
 */
export async function extractBill(job: Job<ExtractBillJob>): Promise<void> {
  logger.info({ jobId: job.id, billId: job.data.billId }, "extract-bill received (stub)");
}
