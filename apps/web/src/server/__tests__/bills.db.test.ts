import { billItems, bills, corrections, files, workspaces } from "@billbuddy/db";
import { createStorage } from "@billbuddy/storage";
import type { TestHelpers } from "better-auth/plugins";
import { asc, eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let currentHeaders = new Headers();
vi.mock("next/headers", () => ({
  headers: async () => currentHeaders,
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

const { auth } = await import("../auth");
const { db } = await import("../db");
const api = await import("../bills");
const route = await import("../../app/api/bills/[id]/route");
const listRoute = await import("../../app/api/bills/route");
const test = ((await auth.$context) as unknown as { test: TestHelpers }).test;

const storage = createStorage({
  endpoint: process.env.S3_ENDPOINT!,
  region: "auto",
  bucket: process.env.S3_BUCKET!,
  accessKeyId: process.env.S3_ACCESS_KEY_ID!,
  secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
});
const deps = { db, storage };

let ws: string;
let userId: string;

/** A signed-in user whose session resolves to their own (auto-created) workspace. */
async function signIn(email: string) {
  const u = await test.saveUser(test.createUser({ name: email.split("@")[0]!, email }));
  const { headers } = await test.login({ userId: u.id });
  currentHeaders = headers;
  const res = await (await import("../../app/api/workspace/route")).GET(
    new Request("http://localhost/api/workspace"),
    undefined,
  );
  const body = (await res.json()) as { workspace?: { id: string }; id?: string };
  return { userId: u.id, workspaceId: (body.workspace?.id ?? body.id)! };
}

/**
 * A bill as extraction leaves it: Sharma Stationers, Maharashtra, items 500 + 150, CGST/SGST 58.50,
 * total 767. `over` changes the stored values (e.g. a misread total).
 */
async function seedBill(
  over: Partial<typeof bills.$inferInsert> = {},
  opts: { createdAt?: Date; workspaceId?: string } = {},
) {
  const workspaceId = opts.workspaceId ?? ws;
  const fileId = crypto.randomUUID();
  await db.insert(files).values({
    id: fileId,
    workspaceId,
    r2Key: `ws/${workspaceId}/files/${fileId}`,
    sha256: fileId.replaceAll("-", "").padEnd(64, "0"),
    mime: "image/jpeg",
    bytes: 100,
    source: "web",
    originalName: "bill.jpg",
    status: "verified",
  });
  const [bill] = await db
    .insert(bills)
    .values({
      workspaceId,
      fileId,
      status: "needs_review",
      vendorName: "Sharma Stationers",
      vendorGstin: "27ABCDE1234F1Z0",
      invoiceNo: "INV-104",
      invoiceDate: "2026-12-03",
      subtotal: 65_000,
      cgst: 5_850,
      sgst: 5_850,
      total: 76_000,
      category: "office_supplies",
      confidence: { vendorName: 0.98, vendorGstin: 0.95, invoiceNo: 0.9, invoiceDate: 0.97, total: 0.5, taxes: 0.95 },
      validationErrors: [{ code: "TOTAL_MISMATCH", message: "x", field: "total" }],
      createdAt: opts.createdAt,
      ...over,
    })
    .returning({ id: bills.id });
  await db.insert(billItems).values([
    { workspaceId, billId: bill!.id, lineNo: 1, description: "A4 paper ream", hsn: "4802", qty: "2", rate: 25_000, gstRateBp: 1800, amount: 50_000 },
    { workspaceId, billId: bill!.id, lineNo: 2, description: "Stapler", hsn: null, qty: "1", rate: 15_000, gstRateBp: 1800, amount: 15_000 },
  ]);
  return bill!.id;
}

/** The form as it loads, with the total fixed to what's printed. */
async function formFor(billId: string, over: Record<string, unknown> = {}) {
  const { bill } = await api.getBill(deps, ws, billId);
  return {
    vendorName: bill.vendorName,
    vendorGstin: bill.vendorGstin,
    invoiceNo: bill.invoiceNo,
    invoiceDate: bill.invoiceDate,
    subtotal: "650.00",
    cgst: "58.50",
    sgst: "58.50",
    igst: null,
    total: "767.00",
    category: bill.category,
    items: [
      { description: "A4 paper ream", hsn: "4802", quantity: "2", rate: "250.00", gstRatePercent: "18", amount: "500.00" },
      { description: "Stapler", hsn: null, quantity: "1", rate: "150.00", gstRatePercent: "18", amount: "150.00" },
    ],
    expectedUpdatedAt: bill.updatedAt,
    ...over,
  };
}

const correctionsFor = (billId: string) =>
  db.select().from(corrections).where(eq(corrections.billId, billId)).orderBy(asc(corrections.field));

beforeAll(() => storage.ensureBucket());
beforeEach(async () => {
  await db.execute(sql`truncate table "user", workspaces cascade`);
  ({ userId, workspaceId: ws } = await signIn("asha@test.local"));
  await db.update(workspaces).set({ stateCode: "27" }).where(eq(workspaces.id, ws));
});

describe("getBill", () => {
  it("returns values, items, failed checks, low-confidence fields and an inline file link", async () => {
    const id = await seedBill();
    const d = await api.getBill(deps, ws, id);
    expect(d.bill).toMatchObject({ status: "needs_review", total: 76_000, vendorGstin: "27ABCDE1234F1Z0" });
    expect(d.bill.items.map((i) => [i.lineNo, i.qty, i.amount])).toEqual([
      [1, "2.000", 50_000],
      [2, "1.000", 15_000],
    ]);
    expect(d.issues.map((i) => i.code)).toEqual(["TOTAL_MISMATCH"]);
    expect(d.lowConfidence).toEqual(["total"]);
    expect(d.file.url).toContain(`ws/${ws}/files/`);
    expect(d.file.url).not.toContain("response-content-disposition");
  });

  it("points to the next bill waiting for review, oldest first", async () => {
    const a = await seedBill({}, { createdAt: new Date("2026-12-01T00:00:00Z") });
    const b = await seedBill({}, { createdAt: new Date("2026-12-02T00:00:00Z") });
    const c = await seedBill({}, { createdAt: new Date("2026-12-03T00:00:00Z") });
    expect((await api.getBill(deps, ws, c)).nextReviewId).toBe(a);
    expect((await api.getBill(deps, ws, a)).nextReviewId).toBe(b);
  });

  it("is a 404 for another workspace's bill", async () => {
    const other = (await db.insert(workspaces).values({ name: "Other" }).returning())[0]!.id;
    const theirs = await seedBill({}, { workspaceId: other });
    await expect(api.getBill(deps, ws, theirs)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("updateBill", () => {
  it("fixing the misread total makes the bill ready and records one correction", async () => {
    const id = await seedBill();
    const res = await api.updateBill(deps, { workspaceId: ws, userId }, id, await formFor(id));

    expect(res.saved).toMatchObject({ status: "ready", issues: [], changes: 1 });
    expect(res.bill).toMatchObject({ status: "ready", total: 76_700 });
    expect(res.lowConfidence).toEqual([]);
    expect(
      (await correctionsFor(id)).map((c) => [c.field, c.oldValue, c.newValue, c.userId]),
    ).toEqual([["total", 76_000, 76_700, userId]]);
  });

  it("re-validates the edit: a wrong total stays in review with the failing check", async () => {
    const id = await seedBill();
    const res = await api.updateBill(deps, { workspaceId: ws, userId }, id, await formFor(id, { total: "780.00" }));
    expect(res.bill.status).toBe("needs_review");
    expect(res.issues.map((i) => i.code)).toEqual(["TOTAL_MISMATCH"]);
  });

  it("accept-as-printed marks it ready, keeps the failing checks and records the override", async () => {
    const id = await seedBill();
    const res = await api.updateBill(
      deps,
      { workspaceId: ws, userId },
      id,
      await formFor(id, { total: "780.00", acceptAsPrinted: true }),
    );
    expect(res.bill.status).toBe("ready");
    expect(res.issues.map((i) => i.code)).toEqual(["TOTAL_MISMATCH"]);
    const override = (await correctionsFor(id)).find((c) => c.field === "acceptedAsPrinted");
    expect(override).toMatchObject({ oldValue: "needs_review", newValue: ["TOTAL_MISMATCH"], userId });
  });

  it("records line item edits, additions and removals", async () => {
    const id = await seedBill({ total: 76_700, validationErrors: [] });
    const form = await formFor(id);
    await api.updateBill(deps, { workspaceId: ws, userId }, id, {
      ...form,
      subtotal: "550.00",
      cgst: "49.50",
      sgst: "49.50",
      total: "649.00",
      items: [form.items[0], { description: "Pens", hsn: "9608.10", quantity: "5", rate: "10", gstRatePercent: "18", amount: "50" }],
    });
    const items = await db.select().from(billItems).where(eq(billItems.billId, id)).orderBy(asc(billItems.lineNo));
    expect(items.map((i) => [i.lineNo, i.description, i.hsn, i.amount])).toEqual([
      [1, "A4 paper ream", "4802", 50_000],
      [2, "Pens", "960810", 5_000],
    ]);
    expect((await correctionsFor(id)).map((c) => c.field)).toEqual([
      "cgst",
      "items.2.amount",
      "items.2.description",
      "items.2.hsn",
      "items.2.qty",
      "items.2.rate",
      "sgst",
      "subtotal",
      "total",
    ]);
  });

  it("flags an edit that makes the invoice a duplicate of another bill", async () => {
    await seedBill({ status: "ready", invoiceNo: "INV-200" });
    const id = await seedBill();
    const res = await api.updateBill(deps, { workspaceId: ws, userId }, id, await formFor(id, { invoiceNo: "INV-200" }));
    expect(res.issues.map((i) => i.code)).toEqual(["DUPLICATE_INVOICE"]);
    expect(res.bill.status).toBe("needs_review");
  });

  it("returns field errors for values that don't parse, and saves nothing", async () => {
    const id = await seedBill();
    await expect(
      api.updateBill(deps, { workspaceId: ws, userId }, id, await formFor(id, { total: "7,67.0.0" })),
    ).rejects.toMatchObject({ code: "VALIDATION", fields: [{ field: "total" }] });
    expect(await correctionsFor(id)).toEqual([]);
  });

  it("refuses an edit from a stale copy (409)", async () => {
    const id = await seedBill();
    const form = await formFor(id);
    await api.updateBill(deps, { workspaceId: ws, userId }, id, form);
    await expect(api.updateBill(deps, { workspaceId: ws, userId }, id, form)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("refuses a bill the worker is still reading (409)", async () => {
    const id = await seedBill({ status: "processing" });
    await expect(
      api.updateBill(deps, { workspaceId: ws, userId }, id, await formFor(id)),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("routes", () => {
  it("PATCH saves for the session's workspace and 404s another workspace's bill", async () => {
    const mine = await seedBill();
    const other = (await db.insert(workspaces).values({ name: "Other" }).returning())[0]!.id;
    const theirs = await seedBill({}, { workspaceId: other });
    const patch = async (id: string, body: unknown) =>
      route.PATCH(
        new Request(`http://localhost/api/bills/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
        { params: Promise.resolve({ id }) },
      );

    const ok = await patch(mine, await formFor(mine));
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { bill: { status: string } }).bill.status).toBe("ready");
    const form = await formFor(mine);
    expect((await patch(theirs, form)).status).toBe(404);
    expect((await patch("not-a-uuid", form)).status).toBe(404);
  });

  it("PATCH with bad values is a 400 listing the fields", async () => {
    const id = await seedBill();
    const res = await route.PATCH(
      new Request(`http://localhost/api/bills/${id}`, {
        method: "PATCH",
        body: JSON.stringify(await formFor(id, { invoiceDate: "2026-02-30" })),
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: "VALIDATION", fields: [{ field: "invoiceDate" }] },
    });
  });

  it("GET without a session is a 401", async () => {
    const id = await seedBill();
    currentHeaders = new Headers();
    const res = await route.GET(new Request(`http://localhost/api/bills/${id}`), {
      params: Promise.resolve({ id }),
    });
    expect(res.status).toBe(401);
  });
});

describe("listBills", () => {
  it("filters by status, category, month and vendor, and counts bills waiting for review", async () => {
    await seedBill({ vendorName: "Sharma Stationers", invoiceDate: "2026-12-03" });
    await seedBill({ vendorName: "Kaveri Fuels", category: "fuel", status: "ready", invoiceDate: "2026-11-20" });
    // Not read yet: no invoice date, so its upload month (India time) counts. 20:00 UTC on Nov 30 is Dec 1 in India.
    await seedBill(
      { vendorName: null, invoiceDate: null, status: "processing" },
      { createdAt: new Date("2026-11-30T20:00:00Z") },
    );

    const names = async (q: Record<string, string>) =>
      (await api.listBills(deps, ws, q)).bills.map((b) => b.vendorName);
    expect(await names({ status: "ready" })).toEqual(["Kaveri Fuels"]);
    expect(await names({ category: "fuel" })).toEqual(["Kaveri Fuels"]);
    expect((await names({ month: "2026-12" })).sort()).toEqual([null, "Sharma Stationers"].sort());
    expect(await names({ month: "2026-11" })).toEqual(["Kaveri Fuels"]);
    expect(await names({ q: "kaveri" })).toEqual(["Kaveri Fuels"]);
    expect(await names({ q: "100%" })).toEqual([]);
    expect((await api.listBills(deps, ws)).needsReview).toBe(1);
  });

  it("pages newest first without skipping or repeating", async () => {
    for (let i = 0; i < 55; i++) {
      await seedBill({ invoiceNo: `INV-${i}` }, { createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, i)) });
    }
    const first = await api.listBills(deps, ws);
    expect(first.bills).toHaveLength(50);
    const second = await api.listBills(deps, ws, { cursor: first.nextCursor! });
    expect(second.bills).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.bills, ...second.bills].map((b) => b.id);
    expect(new Set(ids).size).toBe(55);
  });

  it("GET /api/bills passes the query string through, and rejects a bad filter", async () => {
    await seedBill({ status: "ready" });
    const ok = await listRoute.GET(new Request("http://localhost/api/bills?status=ready"), undefined);
    expect(((await ok.json()) as { bills: unknown[] }).bills).toHaveLength(1);
    expect((await listRoute.GET(new Request("http://localhost/api/bills?status=lost"), undefined)).status).toBe(400);
  });
});

describe("listBills empty filters", () => {
  it("treats empty values as no filter", async () => {
    await seedBill();
    const page = await api.listBills(deps, ws, { month: "", status: "", category: "", q: "" });
    expect(page.bills).toHaveLength(1);
  });
});
