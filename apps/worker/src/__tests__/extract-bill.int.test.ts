import { APIConnectionError, BadRequestError } from "@anthropic-ai/sdk";
import type { BillExtraction } from "@billbuddy/core";
import { billItems, bills, createDb, extractionRuns, files, jobs, workspaces } from "@billbuddy/db";
import { createProducer, createRedis, QUEUES } from "@billbuddy/queue";
import { createStorage } from "@billbuddy/storage";
import type { Worker } from "bullmq";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Deps } from "../deps";
import { startWorkers } from "../workers";
import { FAKE_COST, fakeExtractor } from "../../test/fake-extractor";
import {
  workerTestDatabaseUrl,
  workerTestRedisUrl,
  workerTestStorageConfig,
} from "../../test/test-env";

// Real Postgres, Redis and S3; the model is a scripted fake (no network, no cost).
const prefix = `test-${crypto.randomUUID().slice(0, 8)}`;
const connection = createRedis(workerTestRedisUrl());
const fake = fakeExtractor();
// 2026-12-14 11:30 IST: "today" for date checks and the daily spend cap.
const NOW = new Date("2026-12-14T06:00:00Z");
const deps: Deps = {
  db: createDb(workerTestDatabaseUrl(), { max: 5 }),
  storage: createStorage(workerTestStorageConfig()),
  producer: createProducer(connection, {
    prefix,
    jobOptions: { backoff: { type: "fixed", delay: 300 } },
  }),
  extractBill: fake.extractBill,
  now: () => NOW,
};
const { db, storage, producer } = deps;
let workers: Worker[] = [];
let workspaceId: string;

const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj << >> endobj\ntrailer\n%%EOF\n");

/** Intra-state Maharashtra bill: 500 + 150 = 650, CGST = SGST = 58.50, total 767. Adds up exactly. */
const goodBill = (over: Partial<BillExtraction> = {}): BillExtraction => ({
  vendorName: "Sharma Stationers",
  vendorGstin: "27ABCDE1234F1Z0",
  invoiceNo: "INV-104",
  invoiceDate: "2026-12-03",
  items: [
    { description: "A4 paper ream", hsn: "4802", quantity: "2", rate: "250.00", gstRatePercent: "18", amount: "500.00" },
    { description: "Stapler", hsn: "8472.10", quantity: "1", rate: "150", gstRatePercent: "18", amount: "150.00" },
  ],
  subtotal: "650.00",
  cgst: "58.50",
  sgst: "58.50",
  igst: null,
  total: "767.00",
  category: "office_supplies",
  confidence: { vendorName: 0.98, vendorGstin: 0.95, invoiceNo: 0.9, invoiceDate: 0.97, total: 0.99, taxes: 0.95 },
  ...over,
});

async function waitFor<T>(check: () => Promise<T | undefined | null | false>, ms = 10_000) {
  const until = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > until) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** A verified file and a `processing` bill, as process-upload leaves them. */
async function seedBill(opts: { status?: "processing" | "ready" } = {}) {
  const fileId = crypto.randomUUID();
  const r2Key = `ws/${workspaceId}/files/${fileId}`;
  await db.insert(files).values({
    id: fileId,
    workspaceId,
    r2Key,
    sha256: fileId.replaceAll("-", "").padEnd(64, "0"),
    mime: "application/pdf",
    bytes: PDF.length,
    source: "web",
    originalName: "bill.pdf",
    status: "verified",
  });
  await storage.put(r2Key, PDF, "application/pdf");
  const [bill] = await db
    .insert(bills)
    .values({ workspaceId, fileId, status: opts.status ?? "processing" })
    .returning({ id: bills.id });
  return bill!.id;
}

/** Queue extract-bill for a bill and wait for its job row to finish. */
async function extract(billId: string) {
  const [job] = await db
    .insert(jobs)
    .values({ workspaceId, kind: "extract_bill", subjectId: billId, input: { billId } })
    .returning({ id: jobs.id });
  await producer.enqueue(QUEUES.extractBill, { jobRowId: job!.id, workspaceId, billId });
  return waitFor(async () => {
    const [j] = await db.select().from(jobs).where(eq(jobs.id, job!.id));
    return (j?.status === "succeeded" || j?.status === "failed") && j;
  });
}

const billRow = async (id: string) => (await db.select().from(bills).where(eq(bills.id, id)))[0]!;
const runs = (billId: string) =>
  db.select().from(extractionRuns).where(eq(extractionRuns.billId, billId)).orderBy(asc(extractionRuns.createdAt));
const codes = (b: { validationErrors: { code: string }[] }) => b.validationErrors.map((i) => i.code);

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
  fake.reset();
  await db.execute(sql`truncate table workspaces cascade`);
  const [ws] = await db
    .insert(workspaces)
    .values({ name: "Test", stateCode: "27" })
    .returning({ id: workspaces.id });
  workspaceId = ws!.id;
});

describe("extract-bill", () => {
  it("a clean bill from the cheap model is ready, with items and one logged run", async () => {
    fake.reply("cheap", goodBill());
    const billId = await seedBill();

    const job = await extract(billId);
    expect(job).toMatchObject({ status: "succeeded", attempts: 1 });
    expect(job.result).toMatchObject({ status: "ready", escalated: false, model: "claude-haiku-5-5" });

    const bill = await billRow(billId);
    expect(bill).toMatchObject({
      status: "ready",
      vendorName: "Sharma Stationers",
      vendorGstin: "27ABCDE1234F1Z0",
      invoiceDate: "2026-12-03",
      subtotal: 65_000,
      cgst: 5_850,
      sgst: 5_850,
      igst: null,
      total: 76_700,
      category: "office_supplies",
      validationErrors: [],
    });
    const items = await db.select().from(billItems).where(eq(billItems.billId, billId)).orderBy(asc(billItems.lineNo));
    expect(items.map((i) => [i.lineNo, i.hsn, i.qty, i.rate, i.gstRateBp, i.amount])).toEqual([
      [1, "4802", "2.000", 25_000, 1800, 50_000],
      [2, "847210", "1.000", 15_000, 1800, 15_000],
    ]);

    const [run, ...rest] = await runs(billId);
    expect(rest).toHaveLength(0);
    expect(run).toMatchObject({
      workspaceId,
      model: "claude-haiku-5-5",
      promptVersion: "extract.v1",
      inputTokens: 1500,
      outputTokens: 400,
      costMillipaise: FAKE_COST.cheap,
      error: null,
    });
    expect(fake.calls.map((c) => c.tier)).toEqual(["cheap"]);
    expect(fake.calls[0]!.file.kind).toBe("pdf");
  });

  it("escalates once on low confidence and keeps the strong model's reading", async () => {
    fake.reply("cheap", goodBill({ total: "760.00", confidence: { ...goodBill().confidence, total: 0.4 } }));
    fake.reply("strong", goodBill());
    const billId = await seedBill();

    const job = await extract(billId);
    expect(job.result).toMatchObject({ status: "ready", escalated: true, model: "claude-opus-5-5" });
    expect((await billRow(billId)).total).toBe(76_700);
    expect((await runs(billId)).map((r) => r.model)).toEqual(["claude-haiku-5-5", "claude-opus-5-5"]);
  });

  it("sends a bill whose numbers don't add up to review after one escalation", async () => {
    const wrong = goodBill({ total: "800.00" });
    fake.reply("cheap", wrong);
    fake.reply("strong", wrong);
    const billId = await seedBill();

    await extract(billId);
    const bill = await billRow(billId);
    expect(bill.status).toBe("needs_review");
    expect(codes(bill)).toContain("TOTAL_MISMATCH");
    // The reading is still saved so the review screen can show it.
    expect(bill.total).toBe(80_000);
    expect(fake.calls.map((c) => c.tier)).toEqual(["cheap", "strong"]);
  });

  it("logs a refusal and falls through to the strong model", async () => {
    fake.reply("cheap", "refusal");
    fake.reply("strong", goodBill());
    const billId = await seedBill();

    await extract(billId);
    expect((await billRow(billId)).status).toBe("ready");
    expect((await runs(billId)).map((r) => [r.model, r.error])).toEqual([
      ["claude-haiku-5-5", "refusal"],
      ["claude-opus-5-5", null],
    ]);
  });

  it("asks for manual entry when neither model can read the bill", async () => {
    fake.reply("cheap", "refusal");
    fake.reply("strong", "refusal");
    const billId = await seedBill();

    await extract(billId);
    const bill = await billRow(billId);
    expect(bill.status).toBe("needs_review");
    expect(codes(bill)).toEqual(["EXTRACTION_FAILED"]);
    expect(bill.vendorName).toBeNull();
  });

  it("flags a duplicate invoice (same seller GSTIN + invoice no) without escalating", async () => {
    const first = await seedBill({ status: "ready" });
    await db
      .update(bills)
      .set({ vendorGstin: "27ABCDE1234F1Z0", invoiceNo: "INV-104" })
      .where(eq(bills.id, first));
    fake.reply("cheap", goodBill());
    const billId = await seedBill();

    await extract(billId);
    const bill = await billRow(billId);
    expect(bill.status).toBe("needs_review");
    expect(codes(bill)).toEqual(["DUPLICATE_INVOICE"]);
    expect(fake.calls.map((c) => c.tier)).toEqual(["cheap"]);
  });

  it("stops calling the model once today's budget is spent", async () => {
    // Budget Rs 0.10 = 10 paise = 10,000 millipaise; a strong call costs 12,000.
    await db.update(workspaces).set({ dailyLlmBudgetPaise: 10 }).where(eq(workspaces.id, workspaceId));
    fake.reply("cheap", goodBill({ total: "800.00" }));
    fake.reply("strong", goodBill({ total: "800.00" }));
    const first = await seedBill();
    await extract(first); // cheap (300) + strong (12,000): now over budget

    const second = await seedBill();
    await extract(second);
    const bill = await billRow(second);
    expect(bill.status).toBe("needs_review");
    expect(codes(bill)).toEqual(["SPEND_CAP_REACHED"]);
    expect(await runs(second)).toHaveLength(0);
    expect(fake.calls).toHaveLength(2);
  });

  it("doesn't escalate past the budget; keeps the cheap reading for review", async () => {
    // Budget 10 paise = 10,000 millipaise, 9,800 already spent today: the cheap call (300) goes
    // through, then the escalation would cross the cap, so it isn't made.
    await db.update(workspaces).set({ dailyLlmBudgetPaise: 10 }).where(eq(workspaces.id, workspaceId));
    const earlier = await seedBill({ status: "ready" });
    await db.insert(extractionRuns).values({
      workspaceId,
      billId: earlier,
      model: "claude-haiku-5-5",
      promptVersion: "extract.v1",
      costMillipaise: 9_800,
      createdAt: new Date("2026-12-14T00:00:00Z"), // 05:30 IST today
    });
    fake.reply("cheap", goodBill({ confidence: { ...goodBill().confidence, total: 0.5 } }));
    const billId = await seedBill();

    await extract(billId);
    const bill = await billRow(billId);
    expect(bill).toMatchObject({ status: "needs_review", total: 76_700 });
    expect(codes(bill)).toEqual(["SPEND_CAP_REACHED"]);
    expect(fake.calls.map((c) => c.tier)).toEqual(["cheap"]);
  });

  it("counts the budget per India day: yesterday's spend doesn't block today", async () => {
    await db.update(workspaces).set({ dailyLlmBudgetPaise: 10 }).where(eq(workspaces.id, workspaceId));
    const earlier = await seedBill({ status: "ready" });
    await db.insert(extractionRuns).values({
      workspaceId,
      billId: earlier,
      model: "claude-opus-5-5",
      promptVersion: "extract.v1",
      costMillipaise: 50_000,
      createdAt: new Date("2026-12-13T18:00:00Z"), // 23:30 IST yesterday
    });
    fake.reply("cheap", goodBill());
    const billId = await seedBill();

    await extract(billId);
    expect((await billRow(billId)).status).toBe("ready");
  });

  it("retries a network error and re-uses the run it already paid for", async () => {
    fake.reply("cheap", goodBill({ confidence: { ...goodBill().confidence, vendorName: 0.3 } }));
    fake.reply("strong", new APIConnectionError({ message: "socket hang up" }), goodBill());
    const billId = await seedBill();

    const job = await extract(billId);
    expect(job).toMatchObject({ status: "succeeded", attempts: 2 });
    expect((await billRow(billId)).status).toBe("ready");
    // Cheap ran once: attempt 2 re-used its logged answer instead of paying again.
    expect(fake.calls.map((c) => c.tier)).toEqual(["cheap", "strong", "strong"]);
    expect((await runs(billId)).map((r) => [r.model, r.error, r.costMillipaise])).toEqual([
      ["claude-haiku-5-5", null, FAKE_COST.cheap],
      ["claude-opus-5-5", "connection_error", 0],
      ["claude-opus-5-5", null, FAKE_COST.strong],
    ]);
  });

  it("fails at once on an error retrying can't fix, and logs it", async () => {
    fake.reply("cheap", new BadRequestError(400, undefined, "bad image", new Headers()));
    const billId = await seedBill();

    const job = await extract(billId);
    expect(job).toMatchObject({ status: "failed", attempts: 1 });
    expect(await billRow(billId)).toMatchObject({
      status: "failed",
      failureReason: "The extraction service rejected this bill",
    });
    expect((await runs(billId)).map((r) => r.error)).toEqual(["api_error_400"]);
  });

  it("skips a bill that already left processing (idempotent)", async () => {
    const billId = await seedBill({ status: "ready" });
    const job = await extract(billId);
    expect(job.result).toMatchObject({ skipped: true, status: "ready" });
    expect(fake.calls).toHaveLength(0);
  });
});
