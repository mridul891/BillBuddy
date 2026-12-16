import { describe, expect, it } from "vitest";
import { formatPaise, paiseToInput, toPaise } from "./money";
import { ValidationError } from "./errors";

describe("toPaise", () => {
  it.each([
    ["0", 0],
    ["1", 100],
    ["1.5", 150],
    ["1.05", 105],
    ["1,234.50", 123450],
    ["12,34,567.89", 123456789],
    ["₹ 99.99", 9999],
    ["-250.00", -25000],
    ["  42  ", 4200],
  ])("parses %j as %d paise", (input, expected) => {
    expect(toPaise(input)).toBe(expected);
  });

  it("does not suffer float rounding (0.1 + 0.2 style bugs)", () => {
    expect(toPaise("0.29")).toBe(29);
    expect(toPaise("1.15")).toBe(115);
    expect(toPaise("4.35")).toBe(435);
  });

  it.each(["", "abc", "1.234", "1..2", "1.2.3", "--1", "1e5"])("rejects %j", (input) => {
    expect(() => toPaise(input)).toThrow(ValidationError);
  });
});

describe("formatPaise", () => {
  it.each([
    [0, "₹0.00"],
    [5, "₹0.05"],
    [123450, "₹1,234.50"],
    [123456789, "₹12,34,567.89"],
    [-25000, "-₹250.00"],
  ])("formats %d as %s", (paise, expected) => {
    expect(formatPaise(paise)).toBe(expected);
  });

  it("rejects non-integer paise", () => {
    expect(() => formatPaise(1.5)).toThrow(ValidationError);
  });

  it("round-trips with toPaise", () => {
    expect(toPaise(formatPaise(98765432))).toBe(98765432);
  });
});

describe("paiseToInput", () => {
  it("writes paise as a plain rupee string a form field can hold", () => {
    expect(paiseToInput(76_700)).toBe("767.00");
    expect(paiseToInput(5)).toBe("0.05");
    expect(paiseToInput(-1_050)).toBe("-10.50");
    expect(paiseToInput(null)).toBe("");
  });

  it("round-trips with toPaise", () => {
    expect(toPaise(paiseToInput(123_456_789))).toBe(123_456_789);
  });
});
