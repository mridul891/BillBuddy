import { describe, expect, it } from "vitest";
import {
  ConflictError,
  RateLimitedError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
  toHttpStatus,
  type DomainErrorCode,
} from "./errors";

describe("toHttpStatus", () => {
  it.each<[DomainErrorCode, number]>([
    ["VALIDATION", 400],
    ["UNAUTHENTICATED", 401],
    ["FORBIDDEN", 403],
    ["NOT_FOUND", 404],
    ["CONFLICT", 409],
    ["RATE_LIMITED", 429],
  ])("maps %s to %d", (code, status) => {
    expect(toHttpStatus(code)).toBe(status);
  });
});

describe("domain errors", () => {
  it.each([
    [new ValidationError("x"), "VALIDATION", "ValidationError"],
    [new UnauthenticatedError("x"), "UNAUTHENTICATED", "UnauthenticatedError"],
    [new ForbiddenError("x"), "FORBIDDEN", "ForbiddenError"],
    [new NotFoundError("x"), "NOT_FOUND", "NotFoundError"],
    [new ConflictError("x"), "CONFLICT", "ConflictError"],
    [new RateLimitedError("x"), "RATE_LIMITED", "RateLimitedError"],
  ])("%o carries code and name", (err, code, name) => {
    expect(err.code).toBe(code);
    expect(err.name).toBe(name);
    expect(err).toBeInstanceOf(Error);
  });
});

describe("ValidationError fields", () => {
  it("can carry per-field messages for forms", () => {
    const err = new ValidationError("Check the highlighted fields", [
      { field: "total", message: "Use an amount like 1,234.50" },
    ]);
    expect(err.code).toBe("VALIDATION");
    expect(err.fields).toEqual([{ field: "total", message: "Use an amount like 1,234.50" }]);
    expect(new ValidationError("x").fields).toEqual([]);
  });
});
