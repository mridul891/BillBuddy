import "server-only";
import {
  ConflictError,
  fileObjectKey,
  NotFoundError,
  RateLimitedError,
  type UploadRequest,
} from "@billbuddy/core";
import { bills, files, jobs, type Database } from "@billbuddy/db";
import { QUEUES, type Producer } from "@billbuddy/queue";
import type { Storage } from "@billbuddy/storage";
import { and, count, desc, eq, gt } from "drizzle-orm";

/**
 * Upload, bill and job logic for the route handlers. Every function takes the workspace id
 * from the caller's session (never the request) and filters every query on it.
 * Dependencies are passed in so tests use the real DB with their own bucket and Redis.
 */
export type UploadDeps = { db: Database; storage: Storage; producer: Producer };

/** PRD security: 60 uploads an hour per workspace. */
export const UPLOADS_PER_HOUR = 60;

export type SignResult =
  | { status: "upload"; fileId: string; uploadUrl: string; headers: Record<string, string> }
  | { status: "duplicate"; fileId: string; billId: string };

/**
 * Step 1 of an upload: record the file as pending and return a URL the browser PUTs to.
 * Same bytes already uploaded (same sha256): no second upload, no second LLM call.
 * Same bytes signed but never finished: re-sign the same file, so a retry from the browser resumes.
 */
export async function signUpload(
  { db, storage }: Pick<UploadDeps, "db" | "storage">,
  workspaceId: string,
  req: UploadRequest,
): Promise<SignResult> {
  const findBySha = () =>
    db
      .select({ id: files.id, billId: bills.id })
      .from(files)
      .leftJoin(bills, eq(bills.fileId, files.id))
      .where(and(eq(files.workspaceId, workspaceId), eq(files.sha256, req.sha256)));

  let [existing] = await findBySha();
  if (existing?.billId)
    return { status: "duplicate", fileId: existing.id, billId: existing.billId };

  if (!existing) {
    const [recent] = await db
      .select({ n: count() })
      .from(files)
      .where(
        and(
          eq(files.workspaceId, workspaceId),
          gt(files.createdAt, new Date(Date.now() - 3_600_000)),
        ),
      );
    if ((recent?.n ?? 0) >= UPLOADS_PER_HOUR) {
      throw new RateLimitedError(`Up to ${UPLOADS_PER_HOUR} uploads an hour. Try again later.`);
    }
    const fileId = crypto.randomUUID();
    await db
      .insert(files)
      .values({
        id: fileId,
        workspaceId,
        r2Key: fileObjectKey(workspaceId, fileId),
        sha256: req.sha256,
        mime: req.mime,
        bytes: req.bytes,
        source: "web",
        originalName: req.name,
      })
      // Two tabs uploading the same file at once: the second insert loses and uses the first row.
      .onConflictDoNothing();
    [existing] = await findBySha();
    if (!existing) throw new Error("file row missing after insert");
    if (existing.billId)
      return { status: "duplicate", fileId: existing.id, billId: existing.billId };
  }

  // Pending: the declared type may have been wrong last time; the size is fixed by the hash.
  const [file] = await db
    .update(files)
    .set({ mime: req.mime, originalName: req.name })
    .where(
      and(
        eq(files.id, existing.id),
        eq(files.workspaceId, workspaceId),
        eq(files.status, "pending"),
      ),
    )
    .returning({ id: files.id, r2Key: files.r2Key, bytes: files.bytes });
  if (!file) throw new ConflictError("This file was already processed");

  const uploadUrl = await storage.presignPut(file.r2Key, {
    contentType: req.mime,
    bytes: file.bytes,
  });
  return { status: "upload", fileId: file.id, uploadUrl, headers: { "Content-Type": req.mime } };
}

/**
 * Step 2, after the browser's PUT succeeded: create the bill as `processing` and queue verification.
 * Idempotent end to end: one bill per file, one process_upload job per file, BullMQ job id = row id.
 * The rows are committed first and the enqueue happens after; if Redis is down in between, the
 * hourly sweep re-enqueues rows stuck in `queued`.
 */
export async function createBill(
  { db, producer }: Pick<UploadDeps, "db" | "producer">,
  workspaceId: string,
  fileId: string,
) {
  const { billId, jobRowId } = await db.transaction(async (tx) => {
    const [file] = await tx
      .select({ id: files.id, status: files.status })
      .from(files)
      .where(and(eq(files.id, fileId), eq(files.workspaceId, workspaceId)));
    if (!file) throw new NotFoundError("File not found");

    await tx.insert(bills).values({ workspaceId, fileId }).onConflictDoNothing();
    const [bill] = await tx
      .select({ id: bills.id })
      .from(bills)
      .where(and(eq(bills.fileId, fileId), eq(bills.workspaceId, workspaceId)));
    if (!bill) throw new Error("bill row missing after insert");

    await tx
      .insert(jobs)
      .values({
        workspaceId,
        kind: "process_upload",
        subjectId: fileId,
        input: { fileId, billId: bill.id },
      })
      .onConflictDoNothing();
    const [job] = await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          eq(jobs.kind, "process_upload"),
          eq(jobs.subjectId, fileId),
          eq(jobs.workspaceId, workspaceId),
        ),
      );
    if (!job) throw new Error("job row missing after insert");
    return { billId: bill.id, jobRowId: job.id };
  });

  try {
    await producer.enqueue(QUEUES.processUpload, { jobRowId, workspaceId, fileId, billId });
  } catch (err) {
    // Rows are committed; the sweep will enqueue it. The user still sees "Processing".
    console.error("enqueue failed, left for sweep", err instanceof Error ? err.name : typeof err);
  }
  return { billId, jobId: jobRowId };
}

/** Newest bills first, with the file's display name. */
export async function listBills({ db }: Pick<UploadDeps, "db">, workspaceId: string, limit = 50) {
  return db
    .select({
      id: bills.id,
      status: bills.status,
      failureReason: bills.failureReason,
      vendorName: bills.vendorName,
      total: bills.total,
      createdAt: bills.createdAt,
      fileId: files.id,
      fileName: files.originalName,
      mime: files.mime,
    })
    .from(bills)
    .innerJoin(files, eq(files.id, bills.fileId))
    .where(eq(bills.workspaceId, workspaceId))
    .orderBy(desc(bills.createdAt))
    .limit(limit);
}

/** Single-file retrieval is a 5-minute signed GET, no queue: storage serves the bytes directly. */
export async function fileUrl(
  { db, storage }: Pick<UploadDeps, "db" | "storage">,
  workspaceId: string,
  fileId: string,
) {
  const [file] = await db
    .select({ r2Key: files.r2Key, name: files.originalName, status: files.status })
    .from(files)
    .where(and(eq(files.id, fileId), eq(files.workspaceId, workspaceId)));
  if (!file || file.status === "pending") throw new NotFoundError("File not found");
  return { url: await storage.presignGet(file.r2Key, { downloadName: file.name ?? undefined }) };
}

/** Zipping a month is heavy, so it is a job; the client polls GET /api/jobs/:id for the link. */
export async function startDownload(
  { db, producer }: Pick<UploadDeps, "db" | "producer">,
  workspaceId: string,
  month: string,
) {
  const [job] = await db
    .insert(jobs)
    .values({ workspaceId, kind: "build_download", input: { month } })
    .returning({ id: jobs.id });
  if (!job) throw new Error("job row missing after insert");
  await producer.enqueue(QUEUES.buildDownload, { jobRowId: job.id, workspaceId, month });
  return { jobId: job.id };
}

/** Job status from Postgres (not Redis), scoped to the workspace. Adds a signed link to a finished zip. */
export async function getJob(
  { db, storage }: Pick<UploadDeps, "db" | "storage">,
  workspaceId: string,
  jobId: string,
) {
  const [job] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.workspaceId, workspaceId)));
  if (!job) throw new NotFoundError("Job not found");
  const key = job.result?.key;
  const month = job.input.month;
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    attempts: job.attempts,
    error: job.lastError,
    count: typeof job.result?.count === "number" ? job.result.count : null,
    downloadUrl:
      typeof key === "string"
        ? await storage.presignGet(key, { downloadName: `billbuddy-${String(month)}.zip` })
        : null,
  };
}
