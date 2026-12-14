import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it.each([
    ["/app", "/app"],
    ["/app/bills?status=ready", "/app/bills?status=ready"],
  ])("keeps same-site path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    [undefined],
    [""],
    ["https://evil.example"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["javascript:alert(1)"],
    ["app"],
  ])("falls back to /app for %j (open-redirect guard)", (input) => {
    expect(safeNextPath(input)).toBe("/app");
  });
});
