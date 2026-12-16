import { createHash } from "node:crypto";
import { MAX_UPLOAD_BYTES, type UploadRequest } from "@billbuddy/core";
import { bills, files, jobs, workspaces } from "@billbuddy/db";
import { createProducer, createRedis, QUEUES } from "@billbuddy/queue";
import { createStorage } from "@billbuddy/storage";
import type { TestHelpers } from "better-auth/plugins";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let currentHeaders = new Headers();
vi.mock("next/headers", () => ({
  headers: async () => currentHeaders,
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

const { auth } = await import("../auth");
const { db } = await import("../db");
const uploads = await import("../uploads");
const billsApi = await import("../bills");
const { POST: signRoute } = await import("../../app/api/uploads/sign/route");
const test = ((await auth.$context) as unknown as { test: TestHelpers }).test;

// Real DB, S3 and Redis; a unique queue prefix so no running worker picks these jobs up.
const prefix = `webtest-${crypto.randomUUID().slice(0, 8)}`;
const connection = createRedis(process.env.REDIS_URL!);
const storage = createStorage({
  endpoint: process.env.S3_ENDPOINT!,
  region: "auto",
  bucket: process.env.S3_BUCKET!,
  accessKeyId: process.env.S3_ACCESS_KEY_ID!,
  secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
});
const producer = createProducer(connection, { prefix });
const deps = { db, storage, producer };

const PDF = new TextEncoder().encode("%PDF-1.7\ntest bill\n%%EOF\n");
const request = (bytes = PDF, over: Partial<UploadRequest> = {}): UploadRequest => ({
  name: "bill.pdf",
  mime: "application/pdf",
  bytes: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
  ...over,
});

const newWorkspace = async (name: string) =>
  (await db.insert(workspaces).values({ name }).returning({ id: workspaces.id }))[0]!.id;

let ws: string;

beforeAll(() => storage.ensureBucket());
afterAll(async () => {
  for (const name of Object.values(QUEUES)) await producer.queue(name).obliterate({ force: true });
  await producer.close();
  await connection.quit();
  storage.destroy();
});
beforeEach(async () => {
  await db.execute(sql`truncate table "user", workspaces cascade`);
  ws = await newWorkspace("Mine");
});

describe("POST /api/uploads/sign", () => {
  async function callSign(body: unknown, cookie?: string) {
    currentHeaders = new Headers(cookie ? { cookie } : {});
    const res = await signRoute(
      new Request("http://localhost:3000/api/uploads/sign", {
        method: "POST",
        body: JSON.stringify(body),
      }),
      undefined,
    );
    return { status: res.status, body: await res.json() };
  }

  async function signedInCookie() {
    const u = await test.saveUser(test.createUser({ name: "Asha", email: "asha@test.local" }));
    const { headers } = await test.login({ userId: u.id });
    return headers.get("cookie") ?? "";
  }

  it("401 without a session", async () => {
    expect((await callSign(request())).status).toBe(401);
  });

  it("400 for a file over 10 MB or of another type", async () => {
    const cookie = await signedInCookie();
    expect((await callSign({ ...request(), bytes: MAX_UPLOAD_BYTES + 1 }, cookie)).status).toBe(
      400,
    );
    expect((await callSign({ ...request(), mime: "image/gif" }, cookie)).status).toBe(400);
    expect(await db.$count(files)).toBe(0);
  });

  it("returns an upload URL for the caller's own workspace", async () => {
    const res = await callSign(request(), await signedInCookie());
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("upload");
    const [row] = await db.select().from(files).where(eq(files.id, res.body.fileId));
    expect(row).toMatchObject({ status: "pending", originalName: "bill.pdf", source: "web" });
    expect(row!.r2Key).toBe(`ws/${row!.workspaceId}/files/${row!.id}`);
  });
});

describe("upload service", () => {
  it("sign, PUT to storage, create bill: one bill and one queued job", async () => {
    const sign = await uploads.signUpload(deps, ws, request());
    if (sign.status !== "upload") throw new Error("expected upload");
    const put = await fetch(sign.uploadUrl, { method: "PUT", body: PDF, headers: sign.headers });
    expect(put.status).toBe(200);

    const first = await uploads.createBill(deps, ws, sign.fileId);
    const again = await uploads.createBill(deps, ws, sign.fileId);
    expect(again).toEqual(first);
    expect(await db.$count(bills)).toBe(1);
    expect(await db.$count(jobs)).toBe(1);

    const queued = await producer.queue(QUEUES.processUpload).getJob(first.jobId);
    expect(queued?.data).toEqual({
      jobRowId: first.jobId,
      workspaceId: ws,
      fileId: sign.fileId,
      billId: first.billId,
    });
    expect(await producer.queue(QUEUES.processUpload).count()).toBe(1);
  });

  it("re-signing a pending upload resumes the same file", async () => {
    const a = await uploads.signUpload(deps, ws, request());
    const b = await uploads.signUpload(deps, ws, request(PDF, { name: "renamed.pdf" }));
    expect(b.fileId).toBe(a.fileId);
    expect(await db.$count(files)).toBe(1);
  });

  it("the same bytes after a bill exists is a duplicate, not a new upload", async () => {
    const a = await uploads.signUpload(deps, ws, request());
    const { billId } = await uploads.createBill(deps, ws, a.fileId);
    expect(await uploads.signUpload(deps, ws, request())).toEqual({
      status: "duplicate",
      fileId: a.fileId,
      billId,
    });
  });

  it("the same bytes in another workspace is a separate file", async () => {
    const other = await newWorkspace("Theirs");
    const a = await uploads.signUpload(deps, ws, request());
    const b = await uploads.signUpload(deps, other, request());
    expect(b.fileId).not.toBe(a.fileId);
  });

  it("limits a workspace to 60 new uploads an hour", async () => {
    await db.insert(files).values(
      Array.from({ length: uploads.UPLOADS_PER_HOUR }, (_, i) => ({
        workspaceId: ws,
        r2Key: `ws/${ws}/files/seed-${i}`,
        sha256: createHash("sha256").update(String(i)).digest("hex"),
        mime: "application/pdf",
        bytes: 10,
        source: "web" as const,
      })),
    );
    await expect(uploads.signUpload(deps, ws, request())).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("another workspace's file, bill or job is not found", async () => {
    const other = await newWorkspace("Theirs");
    const sign = await uploads.signUpload(deps, other, request());
    const { jobId } = await uploads.createBill(deps, other, sign.fileId);
    await db.update(files).set({ status: "verified" }).where(eq(files.id, sign.fileId));

    await expect(uploads.createBill(deps, ws, sign.fileId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(uploads.fileUrl(deps, ws, sign.fileId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(uploads.getJob(deps, ws, jobId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await billsApi.listBills(deps, ws)).bills).toEqual([]);
  });

  it("a finished download job comes back with a signed link", async () => {
    const { jobId } = await uploads.startDownload(deps, ws, "2026-12");
    await storage.put(`ws/${ws}/downloads/${jobId}.zip`, new Uint8Array([1, 2]), "application/zip");
    await db
      .update(jobs)
      .set({ status: "succeeded", result: { key: `ws/${ws}/downloads/${jobId}.zip`, count: 1 } })
      .where(eq(jobs.id, jobId));

    const job = await uploads.getJob(deps, ws, jobId);
    expect(job).toMatchObject({ status: "succeeded", count: 1 });
    const res = await fetch(job.downloadUrl!);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("billbuddy-2026-12.zip");
  });
});
