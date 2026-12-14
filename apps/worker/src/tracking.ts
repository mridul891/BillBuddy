import { jobs } from "@billbuddy/db";
import { UnrecoverableError, type Job } from "bullmq";
import { eq } from "drizzle-orm";
import type { Deps } from "./deps";
import { logger } from "./logger";

/**
 * A failure that retrying can't fix (wrong file type, hash mismatch, missing row).
 * BullMQ skips the remaining attempts for UnrecoverableError.
 * The message is a short fixed reason we wrote, safe to store and show: never bill contents.
 */
export class PermanentJobError extends UnrecoverableError {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}

/** Shown when an unexpected error exhausts its retries; the real error only goes to the log by name. */
const GENERIC_REASON = "Processing failed after retries";

type TrackedPayload = { jobRowId: string };
type Processor<T, R> = (job: Job<T>) => Promise<R>;

export const isFinalAttempt = (job: Job, err: unknown) =>
  err instanceof UnrecoverableError || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

export const reasonFor = (err: unknown) =>
  err instanceof PermanentJobError ? err.message : GENERIC_REASON;

/**
 * Wrap a processor so its `jobs` row mirrors what BullMQ is doing: active while running,
 * back to queued (with the error) between retries, then succeeded or failed.
 * `onFinalFailure` runs once, after the last attempt, e.g. to mark the bill failed.
 */
export function tracked<T extends TrackedPayload, R extends Record<string, unknown> | void>(
  deps: Pick<Deps, "db">,
  processor: Processor<T, R>,
  onFinalFailure?: (job: Job<T>, reason: string) => Promise<void>,
): Processor<T, R> {
  const { db } = deps;
  return async (job) => {
    const rowId = job.data.jobRowId;
    const started = Date.now();
    await db
      .update(jobs)
      .set({ status: "active", attempts: job.attemptsMade + 1, startedAt: new Date() })
      .where(eq(jobs.id, rowId));
    try {
      const result = await processor(job);
      await db
        .update(jobs)
        .set({
          status: "succeeded",
          result: result ?? null,
          lastError: null,
          finishedAt: new Date(),
        })
        .where(eq(jobs.id, rowId));
      logger.info({ queue: job.queueName, jobId: job.id, ms: Date.now() - started }, "job done");
      return result;
    } catch (err) {
      const final = isFinalAttempt(job, err);
      const reason = reasonFor(err);
      await db
        .update(jobs)
        .set(
          final
            ? { status: "failed", lastError: reason, finishedAt: new Date() }
            : { status: "queued", lastError: reason },
        )
        .where(eq(jobs.id, rowId));
      if (final && onFinalFailure) await onFinalFailure(job, reason);
      logger.warn(
        {
          queue: job.queueName,
          jobId: job.id,
          attempt: job.attemptsMade + 1,
          final,
          err: err instanceof Error ? err.name : typeof err,
          ms: Date.now() - started,
        },
        "job attempt failed",
      );
      throw err;
    }
  };
}
