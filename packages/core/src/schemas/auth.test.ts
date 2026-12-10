import { describe, expect, it } from "vitest";
import { signInSchema, signUpSchema } from "./auth";

describe("signUpSchema", () => {
  const valid = { name: "Asha Rao", email: "Asha@Example.com ", password: "correct-horse" };

  it("accepts a valid sign-up and normalises email", () => {
    const parsed = signUpSchema.parse(valid);
    expect(parsed.email).toBe("asha@example.com");
    expect(parsed.name).toBe("Asha Rao");
  });

  it("trims the name", () => {
    expect(signUpSchema.parse({ ...valid, name: "  Asha  " }).name).toBe("Asha");
  });

  it.each([
    ["empty name", { name: "   " }],
    ["long name", { name: "a".repeat(101) }],
    ["bad email", { email: "not-an-email" }],
    ["short password", { password: "1234567" }],
    ["huge password", { password: "a".repeat(129) }],
  ])("rejects %s", (_label, patch) => {
    expect(signUpSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });
});

describe("signInSchema", () => {
  it("accepts any non-empty password (strength is only checked at sign-up)", () => {
    expect(signInSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
  });

  it("rejects an empty password", () => {
    expect(signInSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
  });
});
