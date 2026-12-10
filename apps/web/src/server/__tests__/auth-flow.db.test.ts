import { user, workspaceMembers, workspaces } from "@billbuddy/db";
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

/** Sign up through Better Auth's real server API and return the session cookie it issues. */
async function signUp(name: string, email: string, password = "correct-horse-battery") {
  const { headers } = await auth.api.signUpEmail({
    body: { name, email, password },
    returnHeaders: true,
  });
  const setCookie = headers.get("set-cookie") ?? "";
  const cookie = setCookie.split(";")[0];
  if (!cookie) throw new Error("no session cookie returned");
  return cookie;
}

async function callWorkspaceRoute(cookie?: string) {
  currentHeaders = new Headers(cookie ? { cookie } : {});
  const res = await getWorkspace(new Request("http://localhost:3000/api/workspace"), undefined);
  return { status: res.status, body: await res.json() };
}

describe("F1: sign-up and workspace scoping", () => {
  beforeEach(async () => {
    await db.execute(sql`truncate table "user", workspaces cascade`);
  });

  it("sign-up creates the user, one workspace and an owner membership", async () => {
    await signUp("Asha Rao", "asha@test.local");

    const [u] = await db.select().from(user).where(eq(user.email, "asha@test.local"));
    expect(u).toBeDefined();
    const members = await db
      .select({ role: workspaceMembers.role, name: workspaces.name })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, u!.id));
    expect(members).toEqual([{ role: "owner", name: "Asha's workspace" }]);
  });

  it("rejects an invalid sign-up on the server (not just in the form)", async () => {
    await expect(
      auth.api.signUpEmail({
        body: { name: "   ", email: "x@test.local", password: "correct-horse" },
      }),
    ).rejects.toThrow(/name/i);
    expect(await db.$count(user)).toBe(0);
  });

  it("GET /api/workspace returns 401 without a session", async () => {
    const res = await callWorkspaceRoute();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("GET /api/workspace returns only the caller's own workspace", async () => {
    const asha = await signUp("Asha", "asha@test.local");
    const ravi = await signUp("Ravi", "ravi@test.local");

    const a = await callWorkspaceRoute(asha);
    const r = await callWorkspaceRoute(ravi);

    expect(a.status).toBe(200);
    expect(r.status).toBe(200);
    expect(a.body.workspace.name).toBe("Asha's workspace");
    expect(r.body.workspace.name).toBe("Ravi's workspace");
    expect(a.body.workspace.id).not.toBe(r.body.workspace.id);
  });

  it("a forged/garbage session cookie is treated as signed out", async () => {
    const res = await callWorkspaceRoute("better-auth.session_token=forged.value");
    expect(res.status).toBe(401);
  });
});
