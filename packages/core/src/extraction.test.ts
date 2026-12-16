import { describe, expect, it } from "vitest";
import { sampleExtraction } from "./__fixtures__/bills";
import { billExtractionSchema, normalizeExtraction, percentToBp } from "./extraction";

describe("billExtractionSchema", () => {
  it("accepts a full extraction", () => {
    expect(billExtractionSchema.parse(sampleExtraction())).toBeTruthy();
  });
  it("rejects a confidence outside 0..1 and an unknown category", () => {
    const bad = sampleExtraction();
    expect(
      billExtractionSchema.safeParse({ ...bad, confidence: { ...bad.confidence, total: 1.5 } })
        .success,
    ).toBe(false);
    expect(billExtractionSchema.safeParse({ ...bad, category: "snacks" }).success).toBe(false);
  });
});

describe("percentToBp", () => {
  it.each([
    ["18", 1800],
    ["18%", 1800],
    ["2.5", 250],
    ["0.25", 25],
    ["0", 0],
    [" 12 % ", 1200],
  ])("%j -> %d", (input, bp) => {
    expect(percentToBp(input)).toBe(bp);
  });
  it.each(["", "abc", "18.555", "-5", "100.5.1"])("%j -> null", (input) => {
    expect(percentToBp(input)).toBeNull();
  });
});

describe("normalizeExtraction", () => {
  it("turns rupee strings into paise and rates into basis points", () => {
    const { bill, issues } = normalizeExtraction(sampleExtraction());
    expect(issues).toEqual([]);
    expect(bill).toMatchObject({
      vendorName: "Sharma Stationers",
      vendorGstin: "27ABCDE1234F1Z0",
      invoiceDate: "2026-12-03",
      subtotal: 65_000,
      cgst: 5_850,
      sgst: 5_850,
      igst: null,
      total: 76_700,
    });
    expect(bill.items[0]).toEqual({
      lineNo: 1,
      description: "A4 paper ream",
      hsn: "4802",
      qty: "2",
      rate: 25_000,
      gstRateBp: 1800,
      amount: 50_000,
    });
    expect(bill.items[1]!.lineNo).toBe(2);
  });

  it("accepts amounts with commas and the rupee sign", () => {
    const { bill } = normalizeExtraction(sampleExtraction({ total: "₹ 1,23,456.5" }));
    expect(bill.total).toBe(12_345_650);
  });

  it("an unreadable amount becomes null with an issue naming the field", () => {
    const { bill, issues } = normalizeExtraction(sampleExtraction({ cgst: "58.5O" }));
    expect(bill.cgst).toBeNull();
    expect(issues).toEqual([expect.objectContaining({ code: "UNREADABLE_AMOUNT", field: "cgst" })]);
  });

  it("an impossible date becomes null with an issue", () => {
    const { bill, issues } = normalizeExtraction(sampleExtraction({ invoiceDate: "2026-02-30" }));
    expect(bill.invoiceDate).toBeNull();
    expect(issues).toEqual([
      expect.objectContaining({ code: "UNREADABLE_DATE", field: "invoiceDate" }),
    ]);
  });

  it("cleans the GSTIN and blank strings", () => {
    const { bill } = normalizeExtraction(
      sampleExtraction({
        vendorGstin: "27abcde1234f1z0",
        invoiceNo: "  ",
        hsn: undefined,
      } as never),
    );
    expect(bill.vendorGstin).toBe("27ABCDE1234F1Z0");
    expect(bill.invoiceNo).toBeNull();
  });

  it("drops a quantity that isn't a number instead of guessing", () => {
    const ex = sampleExtraction();
    ex.items[0]!.quantity = "2 pcs";
    expect(normalizeExtraction(ex).bill.items[0]!.qty).toBeNull();
    ex.items[0]!.quantity = "2.5";
    expect(normalizeExtraction(ex).bill.items[0]!.qty).toBe("2.5");
  });
});

describe("percentToBp: more cases", () => {
  it.each([
    ["40", 4000],
    ["28", 2800],
    ["7.5", 750],
    ["1.5", 150],
    ["0.1", 10],
    ["18.0", 1800],
    ["18.00", 1800],
    ["1.8%", 180],
    ["09", 900],
  ])("%j -> %d", (input, bp) => {
    expect(percentToBp(input)).toBe(bp);
  });
  it.each(["100", "18.", ".5", "18,5", "%", "  "])("%j -> null", (input) => {
    expect(percentToBp(input)).toBeNull();
  });
});

describe("normalizeExtraction: more cases", () => {
  it("a null or blank GST rate on an item becomes null, not 0", () => {
    const ex = sampleExtraction();
    ex.items[0]!.gstRatePercent = null;
    ex.items[1]!.gstRatePercent = "  ";
    const { bill, issues } = normalizeExtraction(ex);
    expect(bill.items.map((i) => i.gstRateBp)).toEqual([null, null]);
    expect(issues).toEqual([]);
  });

  it("an unparseable GST rate becomes null with an issue, so it is reviewed", () => {
    const ex = sampleExtraction();
    ex.items[0]!.gstRatePercent = "eighteen";
    const { bill, issues } = normalizeExtraction(ex);
    expect(bill.items[0]!.gstRateBp).toBeNull();
    expect(issues).toEqual([
      expect.objectContaining({ code: "UNREADABLE_RATE", field: "items.1.gstRate" }),
    ]);
  });

  it("zero items normalize to an empty list", () => {
    const { bill, issues } = normalizeExtraction(sampleExtraction({ items: [] }));
    expect(bill.items).toEqual([]);
    expect(issues).toEqual([]);
  });

  it("an unreadable item amount names the 1-based line", () => {
    const ex = sampleExtraction();
    ex.items[1]!.amount = "1S0.00";
    const { bill, issues } = normalizeExtraction(ex);
    expect(bill.items[1]!.amount).toBeNull();
    expect(issues).toEqual([
      expect.objectContaining({ code: "UNREADABLE_AMOUNT", field: "items.2.amount" }),
    ]);
  });

  it("zero amounts stay 0, not null", () => {
    const { bill } = normalizeExtraction(sampleExtraction({ cgst: "0", sgst: "0.00", igst: "0" }));
    expect([bill.cgst, bill.sgst, bill.igst]).toEqual([0, 0, 0]);
  });

  it("an empty GSTIN becomes null", () => {
    expect(
      normalizeExtraction(sampleExtraction({ vendorGstin: "   " })).bill.vendorGstin,
    ).toBeNull();
  });

  it("a date in a different format is unreadable", () => {
    const { bill, issues } = normalizeExtraction(sampleExtraction({ invoiceDate: "03/12/2026" }));
    expect(bill.invoiceDate).toBeNull();
    expect(issues.map((i) => i.code)).toEqual(["UNREADABLE_DATE"]);
  });

  it("accepts 29 February only in a leap year", () => {
    expect(
      normalizeExtraction(sampleExtraction({ invoiceDate: "2024-02-29" })).bill.invoiceDate,
    ).toBe("2024-02-29");
    expect(
      normalizeExtraction(sampleExtraction({ invoiceDate: "2025-02-29" })).bill.invoiceDate,
    ).toBeNull();
  });
});
