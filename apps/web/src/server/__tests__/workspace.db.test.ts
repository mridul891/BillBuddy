import { user, workspaceMembers, workspaces } from "@billbuddy/db";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../db";
import { defaultWorkspaceName, ensureWorkspace, findWorkspaceForUser } from "../workspace";

async function reset() {
  await db.execute(sql`truncate table "user", workspaces cascade`);
}

async function insertUser(id: string, name: string) {
  await db.insert(user).values({ id, name, email: `${id}@test.local` });
  return { id, name };
}

describe("defaultWorkspaceName", () => {
  it.each([
    ["Asha Rao", "Asha's workspace"],
    ["  Ravi  ", "Ravi's workspace"],
    ["", "My workspace"],
  ])("%j -> %j", (name, expected) => {
    expect(defaultWorkspaceName(name)).toBe(expected);
  });
});

describe("ensureWorkspace", () => {
  beforeEach(reset);

  it("creates one workspace with the user as owner", async () => {
    const u = await insertUser("u1", "Asha Rao");
    const ctx = await ensureWorkspace(db, u);

    expect(ctx).toMatchObject({ workspaceName: "Asha's workspace", role: "owner" });
    const members = await db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, "u1"));
    expect(members).toHaveLength(1);
  });

  it("is idempotent: a second call returns the same workspace", async () => {
    const u = await insertUser("u1", "Asha");
    const first = await ensureWorkspace(db, u);
    const second = await ensureWorkspace(db, u);
    expect(second.workspaceId).toBe(first.workspaceId);
    expect(await db.$count(workspaces)).toBe(1);
  });

  it("creates exactly one workspace under 10 concurrent first requests", async () => {
    const u = await insertUser("u1", "Asha");
    const results = await Promise.all(Array.from({ length: 10 }, () => ensureWorkspace(db, u)));

    expect(new Set(results.map((r) => r.workspaceId)).size).toBe(1);
    expect(await db.$count(workspaces)).toBe(1);
    expect(await db.$count(workspaceMembers)).toBe(1);
  });

  it("never returns another user's workspace", async () => {
    const a = await insertUser("ua", "Asha");
    const b = await insertUser("ub", "Ravi");
    const wa = await ensureWorkspace(db, a);
    const wb = await ensureWorkspace(db, b);

    expect(wa.workspaceId).not.toBe(wb.workspaceId);
    expect((await findWorkspaceForUser(db, "ub"))?.workspaceId).toBe(wb.workspaceId);
    expect(await findWorkspaceForUser(db, "nobody")).toBeNull();
  });
});
