import { account, user, workspaceMembers, workspaces } from "@billbuddy/db";
import type { TestHelpers } from "better-auth/plugins";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Route handlers read the request via next/headers; in tests we supply them per call.
let currentHeaders = new Headers();
vi.mock("next/headers", () => ({
  headers: async () => currentHeaders,
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

const { auth } = await import("../auth");
const { db } = await import("../db");
const { GET: getWorkspace } = await import("../../app/api/workspace/route");

// Better Auth's testUtils plugin (loaded only when NODE_ENV=test).
const test = ((await auth.$context) as unknown as { test: TestHelpers }).test;

/**
 * Stand-in for a first Google sign-in: saveUser goes through the same internal createUser
 * path the OAuth callback uses (so our databaseHooks run), and login issues a real signed
 * session cookie.
 */
async function firstSignIn(name: string, email: string) {
  const created = await test.saveUser(test.createUser({ name, email, emailVerified: true }));
  const { headers } = await test.login({ userId: created.id });
  return { userId: created.id, cookie: headers.get("cookie") ?? "" };
}

async function callWorkspaceRoute(cookie?: string) {
  currentHeaders = new Headers(cookie ? { cookie } : {});
  const res = await getWorkspace(new Request("http://localhost:3000/api/workspace"), undefined);
  return { status: res.status, body: await res.json() };
}

describe("Google-only auth and workspace scoping", () => {
  beforeEach(async () => {
    await db.execute(sql`truncate table "user", workspaces cascade`);
  });

  it("first sign-in creates the user, one workspace and an owner membership", async () => {
    const { userId } = await firstSignIn("Asha Rao", "asha@test.local");

    const members = await db
      .select({ role: workspaceMembers.role, name: workspaces.name })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, userId));
    expect(members).toEqual([{ role: "owner", name: "Asha's workspace" }]);
  });

  it("email and password sign-up is disabled", async () => {
    await expect(
      auth.api.signUpEmail({
        body: { name: "Mallory", email: "mallory@test.local", password: "correct-horse" },
      }),
    ).rejects.toThrow();
    expect(await db.$count(user)).toBe(0);
    expect(await db.$count(account)).toBe(0);
  });

  it("GET /api/workspace returns 401 without a session", async () => {
    const res = await callWorkspaceRoute();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("GET /api/workspace returns only the caller's own workspace", async () => {
    const asha = await firstSignIn("Asha", "asha@test.local");
    const ravi = await firstSignIn("Ravi", "ravi@test.local");

    const a = await callWorkspaceRoute(asha.cookie);
    const r = await callWorkspaceRoute(ravi.cookie);

    expect(a.status).toBe(200);
    expect(r.status).toBe(200);
    expect(a.body.workspace.name).toBe("Asha's workspace");
    expect(r.body.workspace.name).toBe("Ravi's workspace");
    expect(a.body.workspace.id).not.toBe(r.body.workspace.id);
  });

  it("a forged session cookie is treated as signed out", async () => {
    const res = await callWorkspaceRoute("better-auth.session_token=forged.value");
    expect(res.status).toBe(401);
  });
});
