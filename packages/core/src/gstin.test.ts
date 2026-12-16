import { describe, expect, it } from "vitest";
import { gstinCheckChar, gstinIssue, gstinStateCode, normalizeGstin } from "./gstin";

// Made-up PANs with correct check characters. 27AAPFU0939F1ZV is GSTN's own documentation sample.
const VALID = [
  "27AAPFU0939F1ZV",
  "27ABCDE1234F1Z0",
  "29ABCDE1234F1ZW",
  "07PQRSX5678K1Z0",
  "97ABCDE1234F1ZT",
];

describe("gstinCheckChar", () => {
  it.each(VALID)("computes the check character of %s", (g) => {
    expect(gstinCheckChar(g.slice(0, 14))).toBe(g[14]);
  });
});

describe("gstinIssue", () => {
  it.each(VALID)("accepts %s", (g) => {
    expect(gstinIssue(g)).toBeNull();
  });

  it.each([
    ["27ABCDE1234F1Z", "GSTIN_FORMAT"], // 14 chars
    ["27ABCDE1234F1Z00", "GSTIN_FORMAT"], // 16 chars
    ["2XABCDE1234F1Z0", "GSTIN_FORMAT"], // state not digits
    ["271BCDE1234F1Z0", "GSTIN_FORMAT"], // PAN must start with 5 letters
    ["27ABCDE12X4F1Z0", "GSTIN_FORMAT"], // PAN digits
    ["27ABCDE1234F0Z0", "GSTIN_FORMAT"], // entity number can't be 0
    ["27ABCDE1234F1Y0", "GSTIN_FORMAT"], // 14th char must be Z
    ["00ABCDE1234F1ZR", "GSTIN_STATE"],
    ["45ABCDE1234F1ZR", "GSTIN_STATE"],
    ["27ABCDE1234F1Z1", "GSTIN_CHECKSUM"],
    ["27AAPFU0939F1ZW", "GSTIN_CHECKSUM"],
  ])("%s -> %s", (g, code) => {
    expect(gstinIssue(g)).toBe(code);
  });
});

describe("normalizeGstin", () => {
  it("uppercases and removes spaces and dashes the model may copy from the print", () => {
    expect(normalizeGstin(" 27aapfu 0939f-1zv ")).toBe("27AAPFU0939F1ZV");
  });
  it("turns empty into null", () => {
    expect(normalizeGstin("  ")).toBeNull();
    expect(normalizeGstin(null)).toBeNull();
  });
});

describe("gstinStateCode", () => {
  it("is the first two characters", () => {
    expect(gstinStateCode("29ABCDE1234F1ZW")).toBe("29");
  });
});

// Made-up PANs only; the check character is computed, never copied from a real GSTIN.
const make = (first14: string) => first14 + gstinCheckChar(first14);

describe("gstinIssue: more cases", () => {
  it.each(["38QWERT5678Y1Z", "99QWERT5678Y1Z", "01QWERT5678Y9Z", "33QWERT5678YAZ"])(
    "accepts a generated GSTIN %s + check char",
    (first14) => {
      expect(gstinIssue(make(first14))).toBeNull();
    },
  );

  it("rejects state 39 and 98 as GSTIN_STATE", () => {
    expect(gstinIssue(make("39QWERT5678Y1Z"))).toBe("GSTIN_STATE");
    expect(gstinIssue(make("98QWERT5678Y1Z"))).toBe("GSTIN_STATE");
  });

  it("a lowercase or spaced GSTIN is a format problem until normalized", () => {
    const g = make("27QWERT5678Y1Z");
    expect(gstinIssue(g.toLowerCase())).toBe("GSTIN_FORMAT");
    expect(gstinIssue(`${g.slice(0, 7)} ${g.slice(7)}`)).toBe("GSTIN_FORMAT");
    expect(gstinIssue(normalizeGstin(g.toLowerCase())!)).toBeNull();
  });

  it("an empty string is a format problem", () => {
    expect(gstinIssue("")).toBe("GSTIN_FORMAT");
  });

  it("a GSTIN moved to another valid state keeps the old check char and fails the checksum", () => {
    const g = make("27QWERT5678Y1Z");
    const swapped = "28" + g.slice(2); // still a valid state
    expect(gstinIssue(swapped)).toBe("GSTIN_CHECKSUM");
  });
});

describe("normalizeGstin: more cases", () => {
  it("removes tabs and newlines too", () => {
    const g = make("29QWERT5678Y1Z");
    expect(normalizeGstin(`\t${g.slice(0, 2)}\n${g.slice(2)}`)).toBe(g);
  });
  it("a string of only dashes becomes null", () => {
    expect(normalizeGstin("--")).toBeNull();
  });
});
