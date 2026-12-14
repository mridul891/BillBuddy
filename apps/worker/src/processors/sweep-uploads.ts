import { bills, files, jobs } from "@billbuddy/db";
import { QUEUES } from "@billbuddy/queue";
import { and, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Deps } from "../deps";
import { logger } from "../logger";

/** A signed URL lives 5 minutes; a day is a generous margin before calling an upload abandoned. */
export const ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000;
/** Month zips are a convenience copy; the originals stay. */
export const DOWNLOAD_TTL_MS = 24 * 60 * 60 * 1000;
/** A queued job row this old with nothing running means the enqueue after the DB commit was lost. */
export const STUCK_AFTER_MS = 10 * 60 * 1000;
const BATCH = 500;

const KIND_TO_QUEUE = {
  process_upload: QUEUES.processUpload,
  extract_bill: QUEUES.extractBill,
  build_download: QUEUES.buildDownload,
} as const;

/**
 * Hourly housekeeping (a BullMQ job scheduler, so exactly one runs even with many workers):
 * 1. Abandoned uploads: signed but never turned into a bill. Delete the object and the row.
 *    Files that have a bill are never touched (PRD: never lose the file).
 * 2. Expired month zips: delete the object and drop the key from the job result.
 * 3. Lost enqueues: the web app commits the job row, then enqueues. If Redis was down in
 *    between, the row sits in `queued` forever. Re-enqueue it; BullMQ ignores the job id if it exists.
 */
export function createSweepUploads(deps: Deps, now: () => Date = () => new Date()) {
  const { db, storage, producer } = deps;

  return async function sweepUploads() {
    const t = now().getTime();

    const abandoned = await db
      .select({ id: files.id, r2Key: files.r2Key })
      .from(files)
      .leftJoin(bills, eq(bills.fileId, files.id))
      .where(
        and(
          eq(files.status, "pending"),
          isNull(bills.id),
          lt(files.createdAt, new Date(t - ABANDONED_AFTER_MS)),
        ),
      )
      .limit(BATCH);
    for (const f of abandoned) {
      await storage.delete(f.r2Key);
      // Re-check "no bill" in the delete itself, in case one was created since the select.
      await db
        .delete(files)
        .where(
          and(
            eq(files.id, f.id),
            eq(files.status, "pending"),
            sql`not exists (select 1 from ${bills} where ${bills.fileId} = ${files.id})`,
          ),
        );
    }

    const expired = await db
      .select({ id: jobs.id, result: jobs.result })
      .from(jobs)
      .where(
        and(
          eq(jobs.kind, "build_download"),
          eq(jobs.status, "succeeded"),
          isNotNull(sql`${jobs.result}->>'key'`),
          lt(jobs.finishedAt, new Date(t - DOWNLOAD_TTL_MS)),
        ),
      )
      .limit(BATCH);
    for (const j of expired) {
      const key = j.result?.key;
      if (typeof key === "string") await storage.delete(key);
      await db
        .update(jobs)
        .set({ result: { ...j.result, key: undefined, expired: true } })
        .where(eq(jobs.id, j.id));
    }

    const stuck = await db
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.status, "queued"),
          eq(jobs.attempts, 0),
          lt(jobs.createdAt, new Date(t - STUCK_AFTER_MS)),
        ),
      )
      .limit(BATCH);
    for (const j of stuck) {
      const queue = producer.queue(KIND_TO_QUEUE[j.kind]);
      const data = { ...j.input, jobRowId: j.id, workspaceId: j.workspaceId };
      await queue.add(queue.name, data, { jobId: j.id });
    }

    const counts = { abandoned: abandoned.length, expired: expired.length, requeued: stuck.length };
    logger.info(counts, "sweep done");
    return counts;
  };
}
