import { describe, expect, it } from "vitest";
import {
  billEditSchema,
  billListQuerySchema,
  canonicalQty,
  cleanHsn,
  diffBill,
  indiaToday,
  normalizeEdit,
  reviewedStatus,
  type BillEdit,
  type BillValues,
} from "./review";

const edit = (over: Partial<BillEdit> = {}): BillEdit => ({
  vendorName: "Sharma Stationers",
  vendorGstin: "27abcde1234f1z0",
  invoiceNo: "INV-104",
  invoiceDate: "2026-12-03",
  subtotal: "650.00",
  cgst: "58.50",
  sgst: "58.50",
  igst: null,
  total: "767",
  category: "office_supplies",
  items: [
    { description: "A4 paper ream", hsn: "4802", quantity: "2", rate: "250", gstRatePercent: "18", amount: "500" },
    { description: "Stapler", hsn: null, quantity: "1", rate: "150", gstRatePercent: "18%", amount: "150.00" },
  ],
  acceptAsPrinted: false,
  expectedUpdatedAt: "2026-12-14T06:00:00.000Z",
  ...over,
});

const values = (over: Partial<BillValues> = {}): BillValues => ({
  vendorName: "Sharma Stationers",
  vendorGstin: "27ABCDE1234F1Z0",
  invoiceNo: "INV-104",
  invoiceDate: "2026-12-03",
  subtotal: 65_000,
  cgst: 5_850,
  sgst: 5_850,
  igst: null,
  total: 76_700,
  category: "office_supplies",
  items: [
    { lineNo: 1, description: "A4 paper ream", hsn: "4802", qty: "2.000", rate: 25_000, gstRateBp: 1800, amount: 50_000 },
    { lineNo: 2, description: "Stapler", hsn: null, qty: "1.000", rate: 15_000, gstRateBp: 1800, amount: 15_000 },
  ],
  ...over,
});

describe("billEditSchema", () => {
  it("accepts a form submission and defaults acceptAsPrinted to false", () => {
    const { acceptAsPrinted, ...rest } = edit();
    void acceptAsPrinted;
    expect(billEditSchema.parse(rest).acceptAsPrinted).toBe(false);
  });

  it("rejects an unknown category, an empty description and a non-ISO timestamp", () => {
    expect(billEditSchema.safeParse({ ...edit(), category: "toys" }).success).toBe(false);
    expect(
      billEditSchema.safeParse({ ...edit(), items: [{ ...edit().items[0]!, description: " " }] }).success,
    ).toBe(false);
    expect(billEditSchema.safeParse({ ...edit(), expectedUpdatedAt: "yesterday" }).success).toBe(false);
  });

  it("caps the number of line items", () => {
    const items = Array.from({ length: 201 }, () => edit().items[0]!);
    expect(billEditSchema.safeParse({ ...edit(), items }).success).toBe(false);
  });
});

describe("normalizeEdit", () => {
  it("parses rupee strings into paise and rates into basis points", () => {
    const { bill, fieldErrors } = normalizeEdit(edit());
    expect(fieldErrors).toEqual([]);
    expect(bill).toMatchObject({ subtotal: 65_000, cgst: 5_850, total: 76_700, igst: null });
    expect(bill.items.map((i) => [i.lineNo, i.rate, i.gstRateBp, i.amount])).toEqual([
      [1, 25_000, 1800, 50_000],
      [2, 15_000, 1800, 15_000],
    ]);
  });

  it("cleans the GSTIN and treats blanks as empty", () => {
    const { bill } = normalizeEdit(edit({ vendorGstin: " 27abcde-1234f1z0 ", invoiceNo: "  " }));
    expect(bill.vendorGstin).toBe("27ABCDE1234F1Z0");
    expect(bill.invoiceNo).toBeNull();
  });

  it("marks a person's entry as fully confident", () => {
    const { bill } = normalizeEdit(edit());
    expect(Object.values(bill.confidence).every((c) => c === 1)).toBe(true);
  });

  it("returns a field error for anything that doesn't parse, instead of guessing", () => {
    const bad = edit({
      total: "7,67.0.0",
      invoiceDate: "2026-02-30",
      items: [{ ...edit().items[0]!, quantity: "two", gstRatePercent: "eighteen" }],
    });
    expect(normalizeEdit(bad).fieldErrors.map((e) => e.field).sort()).toEqual([
      "invoiceDate",
      "items.1.gstRate",
      "items.1.quantity",
      "total",
    ]);
  });
});

describe("canonicalQty", () => {
  it("drops trailing zeros so 2.000 and 2 compare equal", () => {
    expect(canonicalQty("2.000")).toBe("2");
    expect(canonicalQty("2.500")).toBe("2.5");
    expect(canonicalQty("10")).toBe("10");
    expect(canonicalQty(null)).toBeNull();
  });
});

describe("diffBill", () => {
  it("finds nothing when only the representation differs", () => {
    const after = { ...values(), items: values().items.map((i) => ({ ...i, qty: canonicalQty(i.qty) })) };
    expect(diffBill(values(), after)).toEqual([]);
  });

  it("records each changed field with old and new values (paise, not rupees)", () => {
    expect(diffBill(values(), values({ total: 76_800, category: "equipment" }))).toEqual([
      { field: "total", oldValue: 76_700, newValue: 76_800 },
      { field: "category", oldValue: "office_supplies", newValue: "equipment" },
    ]);
  });

  it("records a changed line item field by line number", () => {
    const items = values().items.map((i) => (i.lineNo === 2 ? { ...i, amount: 16_000 } : i));
    expect(diffBill(values(), values({ items }))).toEqual([
      { field: "items.2.amount", oldValue: 15_000, newValue: 16_000 },
    ]);
  });

  it("records added and removed lines as whole lines", () => {
    const [first, second] = values().items;
    const added = { lineNo: 3, description: "Pens", hsn: null, qty: "5", rate: 1_000, gstRateBp: 1200, amount: 5_000 };
    expect(diffBill(values(), values({ items: [first!, second!, added] }))).toEqual([
      { field: "items.3", oldValue: null, newValue: { description: "Pens", hsn: null, qty: "5", rate: 1_000, gstRateBp: 1200, amount: 5_000 } },
    ]);
    expect(diffBill(values(), values({ items: [first!] }))).toEqual([
      { field: "items.2", oldValue: { description: "Stapler", hsn: null, qty: "1", rate: 15_000, gstRateBp: 1800, amount: 15_000 }, newValue: null },
    ]);
  });
});

describe("reviewedStatus", () => {
  it("is ready when the checks pass", () => {
    expect(reviewedStatus([], false)).toBe("ready");
  });
  it("stays in review while a check fails, unless accepted as printed", () => {
    const issues = [{ code: "TOTAL_MISMATCH", message: "x" }];
    expect(reviewedStatus(issues, false)).toBe("needs_review");
    expect(reviewedStatus(issues, true)).toBe("ready");
  });
});

describe("indiaToday", () => {
  it("uses the India date, which runs 5:30 ahead of UTC", () => {
    expect(indiaToday(new Date("2026-12-13T18:29:00Z"))).toBe("2026-12-13");
    expect(indiaToday(new Date("2026-12-13T18:30:00Z"))).toBe("2026-12-14");
  });
});

describe("normalizeEdit length limits", () => {
  it("rejects a GSTIN longer than 15 characters and an HSN longer than 8 digits", () => {
    const bad = edit({
      vendorGstin: "27ABCDE1234F1Z0X",
      items: [{ ...edit().items[0]!, hsn: "4802.10.99.1" }],
    });
    expect(normalizeEdit(bad).fieldErrors.map((e) => e.field).sort()).toEqual([
      "items.1.hsn",
      "vendorGstin",
    ]);
  });

  it("stores HSN codes without dots or spaces", () => {
    const { bill } = normalizeEdit(edit({ items: [{ ...edit().items[0]!, hsn: "8472.10" }] }));
    expect(bill.items[0]!.hsn).toBe("847210");
  });
});

describe("cleanHsn", () => {
  it("keeps letters and digits only", () => {
    expect(cleanHsn(" 8472.10 ")).toBe("847210");
    expect(cleanHsn("--")).toBeNull();
    expect(cleanHsn(null)).toBeNull();
  });
});

describe("billListQuerySchema", () => {
  it("accepts filters and drops an empty search", () => {
    expect(
      billListQuerySchema.parse({ month: "2026-12", status: "needs_review", category: "fuel", q: "  " }),
    ).toEqual({ month: "2026-12", status: "needs_review", category: "fuel", q: undefined });
  });
  it("rejects an unknown status or a malformed month", () => {
    expect(billListQuerySchema.safeParse({ status: "lost" }).success).toBe(false);
    expect(billListQuerySchema.safeParse({ month: "2026-13" }).success).toBe(false);
  });
});
