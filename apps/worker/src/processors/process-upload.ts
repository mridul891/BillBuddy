import { createHash } from "node:crypto";
import { MAX_UPLOAD_BYTES, SNIFF_BYTES, sniffMime } from "@billbuddy/core";
import { bills, files } from "@billbuddy/db";
import { payloadSchemas, QUEUES, type Payload } from "@billbuddy/queue";
import type { Job } from "bullmq";
import { and, eq } from "drizzle-orm";
import type { Deps } from "../deps";
import { PermanentJobError, tracked } from "../tracking";
import { enqueueExtract } from "./enqueue-tracked";
import { failBill } from "./fail-bill";

type ProcessUploadJob = Payload<typeof QUEUES.processUpload>;

/**
 * Check that what landed in storage is what the browser promised when the URL was signed:
 * it exists, the size matches, the magic bytes match the declared type, and the hash matches.
 * Then mark the file verified and queue extraction.
 *
 * Retryable: the object isn't visible yet, storage or DB errors.
 * Permanent: anything about the bytes themselves (retrying gives the same answer).
 * Idempotent: an already-verified file skips straight to the (deduplicated) enqueue.
 */
export function createProcessUpload(deps: Deps) {
  const { db, storage } = deps;

  async function reject(workspaceId: string, fileId: string, reason: string): Promise<never> {
    await db
      .update(files)
      .set({ status: "rejected" })
      .where(and(eq(files.id, fileId), eq(files.workspaceId, workspaceId)));
    throw new PermanentJobError(reason);
  }

  async function run(job: Job<ProcessUploadJob>) {
    const { workspaceId, fileId, billId } = payloadSchemas[QUEUES.processUpload].parse(job.data);

    const [file] = await db
      .select()
      .from(files)
      .where(and(eq(files.id, fileId), eq(files.workspaceId, workspaceId)));
    const [bill] = await db
      .select({ id: bills.id })
      .from(bills)
      .where(
        and(eq(bills.id, billId), eq(bills.workspaceId, workspaceId), eq(bills.fileId, fileId)),
      );
    if (!file || !bill) throw new PermanentJobError("Upload not found");
    if (file.status === "rejected") throw new PermanentJobError("File was rejected");

    if (file.status === "pending") {
      const head = await storage.head(file.r2Key);
      // Not there yet: could be eventual consistency, so this one retries.
      if (!head) throw new Error("object not found in storage");
      if (head.bytes !== file.bytes || head.bytes > MAX_UPLOAD_BYTES) {
        await reject(workspaceId, fileId, "File size doesn't match the upload");
      }
      const body = await storage.getBytes(file.r2Key);
      if (sniffMime(body.subarray(0, SNIFF_BYTES)) !== file.mime) {
        await reject(workspaceId, fileId, "File isn't a JPG, PNG, HEIC or PDF");
      }
      const sha256 = createHash("sha256").update(body).digest("hex");
      if (sha256 !== file.sha256) {
        await reject(workspaceId, fileId, "File changed during upload");
      }
      await db
        .update(files)
        .set({ status: "verified" })
        .where(and(eq(files.id, fileId), eq(files.workspaceId, workspaceId)));
    }

    const extractJobId = await enqueueExtract(deps, workspaceId, billId);
    return { extractJobId };
  }

  return tracked<ProcessUploadJob, { extractJobId: string }>(deps, run, (job, reason) =>
    failBill(deps, job.data.workspaceId, job.data.billId, reason),
  );
}
