import { describe, expect, it } from "vitest";
import { connectionOptions, isPooledUrl } from "./client";

describe("isPooledUrl", () => {
  it("recognises Neon's pooled host (-pooler) and PgBouncer-style URLs", () => {
    expect(
      isPooledUrl(
        "postgres://u:p@ep-cool-1234-pooler.ap-southeast-1.aws.neon.tech/db?sslmode=require",
      ),
    ).toBe(true);
    expect(isPooledUrl("postgres://u:p@host:6543/db?pgbouncer=true")).toBe(true);
    expect(
      isPooledUrl("postgres://u:p@ep-cool-1234.ap-southeast-1.aws.neon.tech/db?sslmode=require"),
    ).toBe(false);
    expect(isPooledUrl("postgres://billbuddy:billbuddy@localhost:5432/billbuddy")).toBe(false);
  });
});

describe("connectionOptions", () => {
  it("turns prepared statements off behind a transaction pooler", () => {
    expect(connectionOptions("postgres://u:p@ep-x-pooler.neon.tech/db").prepare).toBe(false);
    expect(connectionOptions("postgres://u:p@localhost/db").prepare).toBe(true);
  });

  it("closes idle connections so a serverless database can sleep", () => {
    expect(connectionOptions("postgres://u:p@localhost/db").idle_timeout).toBe(20);
  });

  it("takes the pool size from options, 10 by default", () => {
    expect(connectionOptions("postgres://u:p@localhost/db").max).toBe(10);
    expect(connectionOptions("postgres://u:p@localhost/db", { max: 3 }).max).toBe(3);
  });
});
