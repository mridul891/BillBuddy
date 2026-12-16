import { describe, expect, it } from "vitest";
import { sampleExtraction } from "./__fixtures__/bills";
import { normalizeExtraction, type BillExtraction } from "./extraction";
import { gstinCheckChar } from "./gstin";
import {
  decideStatus,
  lowConfidenceFields,
  shouldEscalate,
  validateBill,
  type ValidationContext,
} from "./validation";

const MH: ValidationContext = { workspaceStateCode: "27", today: "2026-12-14" };
const codes = (over: Partial<BillExtraction> = {}, ctx = MH) =>
  validateBill(normalizeExtraction(sampleExtraction(over)).bill, ctx).map((i) => i.code);

describe("validateBill: a clean bill", () => {
  it("has no issues", () => {
    expect(codes()).toEqual([]);
  });
  it("still passes when the workspace state is unknown", () => {
    expect(codes({}, { ...MH, workspaceStateCode: null })).toEqual([]);
  });
});

describe("totals", () => {
  it("allows exactly Rs 1 of rounding and flags Rs 1.01", () => {
    expect(codes({ total: "768.00" })).toEqual([]);
    expect(codes({ total: "766.00" })).toEqual([]);
    expect(codes({ total: "768.01" })).toEqual(["TOTAL_MISMATCH"]);
  });

  it("flags items that don't add up to the subtotal (beyond Rs 1)", () => {
    expect(codes({ subtotal: "651.00", total: "768.00" })).toEqual([]);
    expect(codes({ subtotal: "651.01", total: "768.01" })).toEqual(["ITEMS_SUBTOTAL_MISMATCH"]);
  });

  it("uses the items as the subtotal when the bill prints none", () => {
    expect(codes({ subtotal: null })).toEqual([]);
    expect(codes({ subtotal: null, total: "800.00" })).toEqual(["TOTAL_MISMATCH"]);
  });

  it("skips the items check when an item amount is unreadable", () => {
    const ex = sampleExtraction();
    ex.items[1]!.amount = null;
    expect(validateBill(normalizeExtraction(ex).bill, MH).map((i) => i.code)).toEqual([]);
  });

  it("tax with no items and no subtotal can't be checked, so it goes to review", () => {
    expect(codes({ items: [], subtotal: null })).toEqual(["UNVERIFIABLE_TOTAL"]);
  });

  it("a total-only bill without tax is fine (nothing to check)", () => {
    expect(
      codes({ items: [], subtotal: null, cgst: null, sgst: null, vendorGstin: null, total: "250" }),
    ).toEqual([]);
  });

  it("a bill with no total can't be trusted", () => {
    expect(codes({ total: null })).toEqual(["MISSING_TOTAL"]);
  });

  it("a single-item bill with zero tax works", () => {
    const ex = sampleExtraction({
      items: [
        {
          description: "Rice 5 kg",
          hsn: "1006",
          quantity: "1",
          rate: "400",
          gstRatePercent: "0",
          amount: "400",
        },
      ],
      subtotal: "400",
      cgst: "0",
      sgst: "0",
      total: "400",
    });
    expect(validateBill(normalizeExtraction(ex).bill, MH)).toEqual([]);
  });

  it("negative amounts go to review", () => {
    expect(codes({ cgst: "-58.50", sgst: "-58.50", total: "533.00" })).toContain("NEGATIVE_AMOUNT");
  });
});

describe("tax split", () => {
  it("CGST must equal SGST (1 paisa of rounding allowed)", () => {
    expect(codes({ cgst: "58.51", total: "767.01" })).toEqual([]);
    expect(codes({ cgst: "60.50", total: "769.00" })).toEqual(["CGST_SGST_UNEQUAL"]);
  });

  it("IGST with CGST/SGST on one bill is wrong", () => {
    expect(codes({ igst: "117.00", total: "884.00" })).toContain("MIXED_TAX");
  });

  it("same state as the workspace must be CGST + SGST", () => {
    expect(codes({ cgst: null, sgst: null, igst: "117.00" })).toEqual(["WRONG_TAX_TYPE"]);
  });

  it("another state must be IGST", () => {
    const interState = { vendorGstin: "29ABCDE1234F1ZW" };
    expect(codes(interState)).toEqual(["WRONG_TAX_TYPE"]);
    expect(codes({ ...interState, cgst: null, sgst: null, igst: "117.00" })).toEqual([]);
  });

  it("tax charged without a GSTIN is flagged", () => {
    expect(codes({ vendorGstin: null })).toEqual(["TAX_WITHOUT_GSTIN"]);
    expect(
      codes({ vendorGstin: null, cgst: "0", sgst: "0", subtotal: "650", total: "650" }),
    ).toEqual([]);
  });

  it("an unusual item rate is flagged once per item", () => {
    const ex = sampleExtraction();
    ex.items[0]!.gstRatePercent = "1.8";
    const issues = validateBill(normalizeExtraction(ex).bill, MH);
    expect(issues).toEqual([
      expect.objectContaining({ code: "UNKNOWN_GST_RATE", field: "items.1.gstRate" }),
    ]);
  });
});

describe("GSTIN", () => {
  it("bad check character", () => {
    expect(codes({ vendorGstin: "27ABCDE1234F1Z1" })).toEqual(["GSTIN_CHECKSUM"]);
  });
  it("bad state", () => {
    expect(codes({ vendorGstin: "45ABCDE1234F1ZR" })).toEqual(["GSTIN_STATE"]);
  });
  it("bad format, and the tax-type check is skipped when the GSTIN can't be trusted", () => {
    expect(codes({ vendorGstin: "27ABCDE1234" })).toEqual(["GSTIN_FORMAT"]);
  });
});

describe("dates", () => {
  it("rejects a future date", () => {
    expect(codes({ invoiceDate: "2026-12-15" })).toEqual(["DATE_IN_FUTURE"]);
    expect(codes({ invoiceDate: "2026-12-14" })).toEqual([]);
  });
  it("rejects bills older than 18 months", () => {
    expect(codes({ invoiceDate: "2025-06-14" })).toEqual([]);
    expect(codes({ invoiceDate: "2025-06-13" })).toEqual(["DATE_TOO_OLD"]);
  });
  it("a missing date needs review", () => {
    expect(codes({ invoiceDate: null })).toEqual(["MISSING_DATE"]);
  });
});

describe("escalation and status", () => {
  const bill = (over: Partial<BillExtraction> = {}) =>
    normalizeExtraction(sampleExtraction(over)).bill;
  const conf = sampleExtraction().confidence;

  it("lists key fields under 0.7 confidence", () => {
    expect(lowConfidenceFields(bill())).toEqual([]);
    expect(lowConfidenceFields(bill({ confidence: { ...conf, total: 0.69 } }))).toEqual(["total"]);
    expect(lowConfidenceFields(bill({ confidence: { ...conf, total: 0.7 } }))).toEqual([]);
  });

  it("ignores GSTIN and tax confidence when the bill has no GSTIN", () => {
    const b = bill({
      vendorGstin: null,
      cgst: "0",
      sgst: "0",
      total: "650",
      confidence: { ...conf, vendorGstin: 0.1, taxes: 0.1 },
    });
    expect(lowConfidenceFields(b)).toEqual([]);
  });

  it("escalates on low confidence or any issue except a duplicate", () => {
    expect(shouldEscalate(bill(), [])).toBe(false);
    expect(shouldEscalate(bill({ confidence: { ...conf, vendorName: 0.4 } }), [])).toBe(true);
    expect(shouldEscalate(bill(), [{ code: "TOTAL_MISMATCH", message: "x" }])).toBe(true);
    expect(shouldEscalate(bill(), [{ code: "DUPLICATE_INVOICE", message: "x" }])).toBe(false);
  });

  it("is ready only with no issues and confident key fields", () => {
    expect(decideStatus(bill(), [])).toBe("ready");
    expect(decideStatus(bill(), [{ code: "DUPLICATE_INVOICE", message: "x" }])).toBe(
      "needs_review",
    );
    expect(decideStatus(bill({ confidence: { ...conf, invoiceDate: 0.5 } }), [])).toBe(
      "needs_review",
    );
  });
});

// Made-up PANs only; check characters are computed, never copied from a real GSTIN.
const gstin = (first14: string) => first14 + gstinCheckChar(first14);
const DELHI = gstin("07QWERT5678Y1Z");
const OTHER_TERRITORY = gstin("97QWERT5678Y1Z");
const MH_SELLER = gstin("27QWERT5678Y1Z");
const igstOnly = { cgst: null, sgst: null, igst: "117.00" };

describe("totals: more boundaries", () => {
  it("items vs subtotal: 100 paise below is fine, 101 below is flagged", () => {
    expect(codes({ subtotal: "649.00", total: "766.00" })).toEqual([]);
    expect(codes({ subtotal: "648.99", total: "765.99" })).toEqual(["ITEMS_SUBTOTAL_MISMATCH"]);
  });

  it("total: 101 paise below is flagged", () => {
    expect(codes({ total: "765.99" })).toEqual(["TOTAL_MISMATCH"]);
  });

  it("issue carries the field and a rupee message", () => {
    const issues = validateBill(
      normalizeExtraction(sampleExtraction({ subtotal: "651.01", total: "768.01" })).bill,
      MH,
    );
    expect(issues).toEqual([
      expect.objectContaining({ code: "ITEMS_SUBTOTAL_MISMATCH", field: "subtotal" }),
    ]);
  });

  it("zero items: the subtotal is used and totals are still checked", () => {
    expect(codes({ items: [] })).toEqual([]);
    expect(codes({ items: [], total: "800.00" })).toEqual(["TOTAL_MISMATCH"]);
  });

  it("a negative item amount goes to review", () => {
    const ex = sampleExtraction();
    ex.items[1]!.amount = "-150.00";
    const out = validateBill(normalizeExtraction(ex).bill, MH).map((i) => i.code);
    expect(out).toContain("NEGATIVE_AMOUNT");
  });

  it("an all-zero bill with no tax passes", () => {
    const ex = sampleExtraction({
      items: [
        {
          description: "Free sample",
          hsn: null,
          quantity: "1",
          rate: "0",
          gstRatePercent: "0",
          amount: "0",
        },
      ],
      subtotal: "0",
      cgst: "0",
      sgst: "0",
      total: "0",
    });
    expect(validateBill(normalizeExtraction(ex).bill, MH)).toEqual([]);
  });
});

describe("tax split: more boundaries", () => {
  it("CGST/SGST 1 paisa apart either way is fine, 2 paise apart is flagged", () => {
    expect(codes({ sgst: "58.51", total: "767.01" })).toEqual([]);
    expect(codes({ cgst: "58.49", total: "766.99" })).toEqual([]);
    expect(codes({ cgst: "58.52", total: "767.02" })).toEqual(["CGST_SGST_UNEQUAL"]);
    expect(codes({ sgst: "58.48", total: "766.98" })).toEqual(["CGST_SGST_UNEQUAL"]);
  });

  it("only CGST with no SGST is unequal", () => {
    expect(codes({ sgst: null, total: "708.50" })).toEqual(["CGST_SGST_UNEQUAL"]);
  });

  it("an IGST-only inter-state bill with a valid GSTIN is clean and ready", () => {
    const b = normalizeExtraction(sampleExtraction({ vendorGstin: DELHI, ...igstOnly })).bill;
    const issues = validateBill(b, MH);
    expect(issues).toEqual([]);
    expect(decideStatus(b, issues)).toBe("ready");
    expect(shouldEscalate(b, issues)).toBe(false);
  });

  it("an inter-state bill charging CGST + SGST is the wrong tax type", () => {
    expect(codes({ vendorGstin: DELHI })).toEqual(["WRONG_TAX_TYPE"]);
  });

  it("a 97 (Other Territory) seller is inter-state for a Maharashtra workspace", () => {
    expect(codes({ vendorGstin: OTHER_TERRITORY, ...igstOnly })).toEqual([]);
    expect(codes({ vendorGstin: OTHER_TERRITORY })).toEqual(["WRONG_TAX_TYPE"]);
  });

  it("a 97 seller is intra-state for a 97 workspace", () => {
    const ctx = { ...MH, workspaceStateCode: "97" };
    expect(codes({ vendorGstin: OTHER_TERRITORY }, ctx)).toEqual([]);
    expect(codes({ vendorGstin: OTHER_TERRITORY, ...igstOnly }, ctx)).toEqual(["WRONG_TAX_TYPE"]);
  });

  it("no tax-type check when the bill charges no tax", () => {
    expect(
      codes({ vendorGstin: DELHI, cgst: "0", sgst: "0", igst: "0", subtotal: "650", total: "650" }),
    ).toEqual([]);
  });

  it("no tax-type check when the workspace state is unknown", () => {
    expect(codes({ vendorGstin: DELHI }, { ...MH, workspaceStateCode: null })).toEqual([]);
  });

  it("IGST without a GSTIN is flagged", () => {
    expect(codes({ vendorGstin: null, ...igstOnly })).toEqual(["TAX_WITHOUT_GSTIN"]);
  });

  it("items with a null GST rate are not flagged as unknown rates", () => {
    const ex = sampleExtraction();
    ex.items[0]!.gstRatePercent = null;
    ex.items[1]!.gstRatePercent = null;
    expect(validateBill(normalizeExtraction(ex).bill, MH)).toEqual([]);
  });

  it("every standard slab, including 40%, is accepted", () => {
    for (const pct of ["0", "0.1", "0.25", "1.5", "3", "5", "6", "7.5", "12", "18", "28", "40"]) {
      const ex = sampleExtraction();
      ex.items[0]!.gstRatePercent = pct;
      expect(validateBill(normalizeExtraction(ex).bill, MH)).toEqual([]);
    }
  });

  it("two unusual rates give two issues, one per line", () => {
    const ex = sampleExtraction();
    ex.items[0]!.gstRatePercent = "1.8";
    ex.items[1]!.gstRatePercent = "15";
    expect(validateBill(normalizeExtraction(ex).bill, MH).map((i) => i.field)).toEqual([
      "items.1.gstRate",
      "items.2.gstRate",
    ]);
  });
});

describe("GSTIN through normalizeExtraction", () => {
  it("a lowercase, spaced, dashed GSTIN is cleaned and then valid", () => {
    const messy = ` ${MH_SELLER.slice(0, 2)} ${MH_SELLER.slice(2, 12).toLowerCase()}-${MH_SELLER.slice(12).toLowerCase()} `;
    expect(codes({ vendorGstin: messy })).toEqual([]);
  });

  it("a lowercase inter-state GSTIN is still checked for tax type after cleaning", () => {
    expect(codes({ vendorGstin: DELHI.toLowerCase() })).toEqual(["WRONG_TAX_TYPE"]);
  });

  it("an invalid-format GSTIN never also produces WRONG_TAX_TYPE", () => {
    expect(codes({ vendorGstin: "29QWERT5678" })).toEqual(["GSTIN_FORMAT"]);
    expect(codes({ vendorGstin: "27QWERT5678", ...igstOnly })).toEqual(["GSTIN_FORMAT"]);
  });

  it("a bad-checksum or bad-state GSTIN also skips the tax-type check", () => {
    const badCheck = DELHI.slice(0, 14) + (DELHI[14] === "A" ? "B" : "A");
    expect(codes({ vendorGstin: badCheck })).toEqual(["GSTIN_CHECKSUM"]);
    expect(codes({ vendorGstin: gstin("45QWERT5678Y1Z") })).toEqual(["GSTIN_STATE"]);
  });

  it("a GSTIN issue carries the vendorGstin field", () => {
    const issues = validateBill(
      normalizeExtraction(sampleExtraction({ vendorGstin: "29QWERT5678" })).bill,
      MH,
    );
    expect(issues).toEqual([
      expect.objectContaining({ code: "GSTIN_FORMAT", field: "vendorGstin" }),
    ]);
  });
});

describe("dates: month-end arithmetic for the 18-month rule", () => {
  const on = (today: string, invoiceDate: string) => codes({ invoiceDate }, { ...MH, today });

  it("today 2026-08-31 -> oldest allowed 2025-02-28", () => {
    expect(on("2026-08-31", "2025-02-28")).toEqual([]);
    expect(on("2026-08-31", "2025-02-27")).toEqual(["DATE_TOO_OLD"]);
  });

  it("today 2025-08-31 -> oldest allowed 2024-02-29 (leap year)", () => {
    expect(on("2025-08-31", "2024-02-29")).toEqual([]);
    expect(on("2025-08-31", "2024-02-28")).toEqual(["DATE_TOO_OLD"]);
  });

  it("today 2026-07-31 -> oldest allowed 2025-01-31", () => {
    expect(on("2026-07-31", "2025-01-31")).toEqual([]);
    expect(on("2026-07-31", "2025-01-30")).toEqual(["DATE_TOO_OLD"]);
  });

  it("today 2026-12-31 -> oldest allowed 2025-06-30 (30-day month)", () => {
    expect(on("2026-12-31", "2025-06-30")).toEqual([]);
    expect(on("2026-12-31", "2025-06-29")).toEqual(["DATE_TOO_OLD"]);
  });

  it("today 2027-01-01 crosses a year boundary -> oldest allowed 2025-07-01", () => {
    expect(on("2027-01-01", "2025-07-01")).toEqual([]);
    expect(on("2027-01-01", "2025-06-30")).toEqual(["DATE_TOO_OLD"]);
  });

  it("an unreadable date is reported once as unreadable and once as missing", () => {
    const { bill, issues } = normalizeExtraction(sampleExtraction({ invoiceDate: "2026-13-01" }));
    expect(issues.map((i) => i.code)).toEqual(["UNREADABLE_DATE"]);
    expect(validateBill(bill, MH).map((i) => i.code)).toEqual(["MISSING_DATE"]);
  });
});

describe("escalation and status: more cases", () => {
  const bill = (over: Partial<BillExtraction> = {}) =>
    normalizeExtraction(sampleExtraction(over)).bill;
  const conf = sampleExtraction().confidence;

  it("invoiceNo confidence is not a key field", () => {
    expect(lowConfidenceFields(bill({ confidence: { ...conf, invoiceNo: 0.1 } }))).toEqual([]);
  });

  it("lists every low key field in a fixed order", () => {
    const all = {
      ...conf,
      vendorName: 0.1,
      vendorGstin: 0.1,
      invoiceDate: 0.1,
      total: 0.1,
      taxes: 0.1,
    };
    expect(lowConfidenceFields(bill({ confidence: all }))).toEqual([
      "vendorName",
      "vendorGstin",
      "invoiceDate",
      "total",
      "taxes",
    ]);
  });

  it("GSTIN and tax confidence count when a GSTIN is present", () => {
    expect(lowConfidenceFields(bill({ confidence: { ...conf, taxes: 0.69 } }))).toEqual(["taxes"]);
  });

  it("escalates when a duplicate comes with another issue", () => {
    expect(
      shouldEscalate(bill(), [
        { code: "DUPLICATE_INVOICE", message: "x" },
        { code: "DATE_TOO_OLD", message: "y" },
      ]),
    ).toBe(true);
  });

  it("an extraction issue alone (unreadable amount) escalates and needs review", () => {
    const issues = [{ code: "UNREADABLE_AMOUNT", message: "x", field: "cgst" }];
    expect(shouldEscalate(bill(), issues)).toBe(true);
    expect(decideStatus(bill(), issues)).toBe("needs_review");
  });
});
