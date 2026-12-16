import { createHash } from "node:crypto";
import { fileObjectKey } from "@billbuddy/core";
import { bills, createDb, files, jobs, workspaces } from "@billbuddy/db";
import { createProducer, createRedis, QUEUES } from "@billbuddy/queue";
import { createStorage } from "@billbuddy/storage";
import type { Worker } from "bullmq";
import { and, eq, sql } from "drizzle-orm";
import { unzipSync } from "fflate";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Deps } from "../deps";
import { createSweepUploads } from "../processors/sweep-uploads";
import { startWorkers } from "../workers";
import { fakeExtractor } from "../../test/fake-extractor";
import {
  workerTestDatabaseUrl,
  workerTestRedisUrl,
  workerTestStorageConfig,
} from "../../test/test-env";

// Real Postgres, Redis and S3 (docker compose). The queue prefix is unique per run, so a dev
// worker running on the same Redis never sees these jobs.
const prefix = `test-${crypto.randomUUID().slice(0, 8)}`;
const connection = createRedis(workerTestRedisUrl());
// Extraction itself is covered in extract-bill.int.test.ts; here the model always refuses, which
// is enough to see the bill leave `processing` without a network call.
const fake = fakeExtractor();
fake.reply("cheap", "refusal");
fake.reply("strong", "refusal");
const deps: Deps = {
  extractBill: fake.extractBill,
  db: createDb(workerTestDatabaseUrl(), { max: 5 }),
  storage: createStorage(workerTestStorageConfig()),
  // Short fixed backoff keeps retry tests fast; production uses exponential 2 s / 4 s.
  producer: createProducer(connection, {
    prefix,
    jobOptions: { backoff: { type: "fixed", delay: 300 } },
  }),
};
const { db, storage, producer } = deps;
let workers: Worker[] = [];

const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj << >> endobj\ntrailer\n%%EOF\n");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

async function waitFor<T>(check: () => Promise<T | undefined | null | false>, ms = 10_000) {
  const until = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > until) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 100));
  }
}

let workspaceId: string;

/** A file row as the sign route creates it, optionally with the bytes already in storage. */
async function seedFile(opts: {
  bytes: Uint8Array;
  mime: string;
  upload?: Uint8Array | null;
  createdAt?: Date;
  status?: "pending" | "verified";
}) {
  const id = crypto.randomUUID();
  const r2Key = fileObjectKey(workspaceId, id);
  await db.insert(files).values({
    id,
    workspaceId,
    r2Key,
    sha256: sha(opts.bytes),
    mime: opts.mime,
    bytes: opts.bytes.length,
    source: "web",
    originalName: `bill-${id.slice(0, 4)}.pdf`,
    status: opts.status ?? "pending",
    createdAt: opts.createdAt,
  });
  const upload = opts.upload === undefined ? opts.bytes : opts.upload;
  if (upload) await storage.put(r2Key, upload, opts.mime);
  return { id, r2Key };
}

/** What POST /api/bills does: bill + job row, then enqueue. */
async function submit(fileId: string) {
  const [bill] = await db.insert(bills).values({ workspaceId, fileId }).returning({ id: bills.id });
  const [job] = await db
    .insert(jobs)
    .values({
      workspaceId,
      kind: "process_upload",
      subjectId: fileId,
      input: { fileId, billId: bill!.id },
    })
    .returning({ id: jobs.id });
  await producer.enqueue(QUEUES.processUpload, {
    jobRowId: job!.id,
    workspaceId,
    fileId,
    billId: bill!.id,
  });
  return { billId: bill!.id, jobId: job!.id };
}

const jobRow = async (id: string) => (await db.select().from(jobs).where(eq(jobs.id, id)))[0]!;
const billRow = async (id: string) => (await db.select().from(bills).where(eq(bills.id, id)))[0]!;
const fileRow = async (id: string) => (await db.select().from(files).where(eq(files.id, id)))[0];
const finished = (id: string) =>
  waitFor(async () => {
    const j = await jobRow(id);
    return (j.status === "succeeded" || j.status === "failed") && j;
  });

beforeAll(async () => {
  await storage.ensureBucket();
  workers = startWorkers(deps, connection, prefix);
  await Promise.all(workers.map((w) => w.waitUntilReady()));
});

afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
  for (const name of Object.values(QUEUES)) await producer.queue(name).obliterate({ force: true });
  await producer.close();
  await connection.quit();
  storage.destroy();
});

beforeEach(async () => {
  await db.execute(sql`truncate table workspaces cascade`);
  const [ws] = await db
    .insert(workspaces)
    .values({ name: "Test" })
    .returning({ id: workspaces.id });
  workspaceId = ws!.id;
});

describe("process-upload", () => {
  it("verifies a good upload and queues extraction once", async () => {
    const file = await seedFile({ bytes: PDF, mime: "application/pdf" });
    const { billId, jobId } = await submit(file.id);

    const job = await finished(jobId);
    expect(job).toMatchObject({ status: "succeeded", attempts: 1, lastError: null });
    expect((await fileRow(file.id))?.status).toBe("verified");

    const extract = await waitFor(async () => {
      const [row] = await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.kind, "extract_bill"), eq(jobs.subjectId, billId)));
      return row?.status === "succeeded" && row;
    });
    expect(job.result).toEqual({ extractJobId: extract.id });
    // The (fake) model couldn't read it, so the bill waits for a person.
    expect((await billRow(billId)).status).toBe("needs_review");
  });

  it("running the same job again is a no-op (idempotent)", async () => {
    const file = await seedFile({ bytes: PDF, mime: "application/pdf" });
    const { billId, jobId } = await submit(file.id);
    await finished(jobId);

    // Same job id: BullMQ ignores it while the first is kept; a new id simulates a manual re-run.
    await producer.enqueue(QUEUES.processUpload, {
      jobRowId: jobId,
      workspaceId,
      fileId: file.id,
      billId,
    });
    await db.update(jobs).set({ status: "queued" }).where(eq(jobs.id, jobId));
    await producer
      .queue(QUEUES.processUpload)
      .add("rerun", { jobRowId: jobId, workspaceId, fileId: file.id, billId });
    await finished(jobId);

    const extractRows = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.kind, "extract_bill"), eq(jobs.subjectId, billId)));
    expect(extractRows).toHaveLength(1);
  });

  it("rejects bytes that aren't the declared type, without retrying", async () => {
    const file = await seedFile({ bytes: PDF, mime: "image/png" });
    const { billId, jobId } = await submit(file.id);

    expect(await finished(jobId)).toMatchObject({
      status: "failed",
      attempts: 1,
      lastError: "File isn't a JPG, PNG, HEIC or PDF",
    });
    expect((await fileRow(file.id))?.status).toBe("rejected");
    expect(await billRow(billId)).toMatchObject({
      status: "failed",
      failureReason: "File isn't a JPG, PNG, HEIC or PDF",
    });
    // Never lose the file: the object and row are still there.
    expect(await storage.head(file.r2Key)).not.toBeNull();
  });

  it("rejects bytes whose hash doesn't match what was signed", async () => {
    const other = new Uint8Array(PNG);
    other[PNG.length - 1] = 9;
    const file = await seedFile({ bytes: PNG, mime: "image/png", upload: other });
    const { billId, jobId } = await submit(file.id);
    expect(await finished(jobId)).toMatchObject({ status: "failed", attempts: 1 });
    expect((await billRow(billId)).failureReason).toBe("File changed during upload");
  });

  it("retries while the object is missing, then succeeds when it appears", async () => {
    const file = await seedFile({ bytes: PDF, mime: "application/pdf", upload: null });
    const { jobId } = await submit(file.id);

    await waitFor(async () => {
      const j = await jobRow(jobId);
      return j.status === "queued" && j.attempts === 1 && j.lastError;
    });
    await storage.put(file.r2Key, PDF, "application/pdf");

    expect(await finished(jobId)).toMatchObject({
      status: "succeeded",
      attempts: 2,
      lastError: null,
    });
  });

  it("after 3 failed attempts marks the job and bill failed, and keeps the file", async () => {
    const file = await seedFile({ bytes: PDF, mime: "application/pdf", upload: null });
    const { billId, jobId } = await submit(file.id);

    expect(await finished(jobId)).toMatchObject({
      status: "failed",
      attempts: 3,
      lastError: "Processing failed after retries",
    });
    expect(await billRow(billId)).toMatchObject({
      status: "failed",
      failureReason: "Processing failed after retries",
    });
    expect(await fileRow(file.id)).toBeDefined();
  });
});

describe("build-download", () => {
  async function download(month: string) {
    const [job] = await db
      .insert(jobs)
      .values({ workspaceId, kind: "build_download", input: { month } })
      .returning({ id: jobs.id });
    await producer.enqueue(QUEUES.buildDownload, { jobRowId: job!.id, workspaceId, month });
    return finished(job!.id);
  }

  it("zips the month's verified originals, and nothing else", async () => {
    const dec = new Date("2026-12-05T10:00:00Z");
    await seedFile({ bytes: PDF, mime: "application/pdf", status: "verified", createdAt: dec });
    await seedFile({ bytes: PNG, mime: "image/png", status: "verified", createdAt: dec });
    await seedFile({ bytes: new Uint8Array([...PDF, 1]), mime: "application/pdf", createdAt: dec }); // pending
    await seedFile({
      bytes: new Uint8Array([...PNG, 1]),
      mime: "image/png",
      status: "verified",
      createdAt: new Date("2026-11-30T23:00:00Z"),
    });

    const job = await download("2026-12");
    expect(job.status).toBe("succeeded");
    expect(job.result).toMatchObject({ count: 2 });

    const zip = unzipSync(await storage.getBytes(String(job.result!.key)));
    const entries = Object.entries(zip).sort(([a], [b]) => a.localeCompare(b));
    expect(entries.map(([name]) => name.replace(/-.*\./, "-*."))).toEqual([
      "001-*.pdf",
      "002-*.png",
    ]);
    expect(entries[0]![1]).toEqual(PDF);
    expect(entries[1]![1]).toEqual(PNG);
  });

  it("an empty month succeeds with no file", async () => {
    expect(await download("2026-01")).toMatchObject({ status: "succeeded", result: { count: 0 } });
  });
});

describe("sweep", () => {
  const dayLater = () => new Date(Date.now() + 25 * 60 * 60 * 1000);

  it("deletes abandoned uploads but never a file that has a bill", async () => {
    const abandoned = await seedFile({ bytes: PDF, mime: "application/pdf" });
    const withBill = await seedFile({ bytes: PNG, mime: "image/png" });
    await db.insert(bills).values({ workspaceId, fileId: withBill.id });

    const counts = await createSweepUploads(deps, dayLater)();

    expect(counts.abandoned).toBe(1);
    expect(await fileRow(abandoned.id)).toBeUndefined();
    expect(await storage.head(abandoned.r2Key)).toBeNull();
    expect(await fileRow(withBill.id)).toBeDefined();
    expect(await storage.head(withBill.r2Key)).not.toBeNull();
  });

  it("re-enqueues a job row whose enqueue was lost", async () => {
    const file = await seedFile({ bytes: PDF, mime: "application/pdf" });
    const [bill] = await db.insert(bills).values({ workspaceId, fileId: file.id }).returning();
    const [job] = await db
      .insert(jobs)
      .values({
        workspaceId,
        kind: "process_upload",
        subjectId: file.id,
        input: { fileId: file.id, billId: bill!.id },
      })
      .returning();
    // No enqueue: as if Redis was down right after the commit.

    const counts = await createSweepUploads(deps, dayLater)();
    expect(counts.requeued).toBe(1);
    expect(await finished(job!.id)).toMatchObject({ status: "succeeded" });
  });
});
