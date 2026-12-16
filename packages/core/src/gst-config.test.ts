import { describe, expect, it } from "vitest";
import {
  BILL_CATEGORIES,
  CGST_SGST_TOLERANCE_PAISE,
  GST_RATES_BP,
  GST_STATE_CODES,
  MAX_BILL_AGE_MONTHS,
  MIN_KEY_FIELD_CONFIDENCE,
  TOTAL_TOLERANCE_PAISE,
} from "./gst-config";

describe("GST config", () => {
  it("has the 38 state codes plus 97 and 99", () => {
    const codes = Object.keys(GST_STATE_CODES);
    expect(codes).toHaveLength(40);
    expect(GST_STATE_CODES["27"]).toBe("Maharashtra");
    expect(GST_STATE_CODES["29"]).toBe("Karnataka");
    expect(GST_STATE_CODES["38"]).toBe("Ladakh");
    expect(GST_STATE_CODES["97"]).toBe("Other Territory");
    expect(GST_STATE_CODES["00"]).toBeUndefined();
    expect(GST_STATE_CODES["39"]).toBeUndefined();
  });

  it("rates are integer basis points and include the main slabs", () => {
    for (const r of GST_RATES_BP) expect(Number.isInteger(r)).toBe(true);
    for (const r of [0, 500, 1200, 1800, 2800, 4000]) expect(GST_RATES_BP).toContain(r);
  });

  it("tolerance is Rs 1", () => {
    expect(TOTAL_TOLERANCE_PAISE).toBe(100);
  });

  it("categories end with other", () => {
    expect(BILL_CATEGORIES.at(-1)).toBe("other");
  });
});

describe("GST config: additional invariants", () => {
  it("every state code is two digits and 39-96, 98 are absent", () => {
    for (const code of Object.keys(GST_STATE_CODES)) expect(code).toMatch(/^\d{2}$/);
    expect(GST_STATE_CODES["99"]).toBe("Centre Jurisdiction");
    expect(GST_STATE_CODES["96"]).toBeUndefined();
    expect(GST_STATE_CODES["98"]).toBeUndefined();
  });

  it("rates are unique, sorted and between 0% and 100%", () => {
    expect(new Set(GST_RATES_BP).size).toBe(GST_RATES_BP.length);
    expect([...GST_RATES_BP].sort((a, b) => a - b)).toEqual(GST_RATES_BP);
    for (const r of GST_RATES_BP) {
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(10_000);
    }
  });

  it("pins the other thresholds", () => {
    expect(CGST_SGST_TOLERANCE_PAISE).toBe(1);
    expect(MAX_BILL_AGE_MONTHS).toBe(18);
    expect(MIN_KEY_FIELD_CONFIDENCE).toBe(0.7);
  });

  it("categories have no duplicates", () => {
    expect(new Set(BILL_CATEGORIES).size).toBe(BILL_CATEGORIES.length);
  });
});
