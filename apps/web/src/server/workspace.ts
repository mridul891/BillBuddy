import { type Database, workspaceMembers, workspaces } from "@billbuddy/db";
import { asc, desc, eq, sql } from "drizzle-orm";

// Plain functions that take the db as an argument, so integration tests can call them directly.

export type WorkspaceContext = {
  workspaceId: string;
  workspaceName: string;
  role: "owner" | "ca_viewer";
};

/** Default name: "Asha's workspace" from "Asha Rao". */
export function defaultWorkspaceName(userName: string): string {
  const first = userName.trim().split(/\s+/)[0];
  return first ? `${first}'s workspace` : "My workspace";
}

/**
 * The workspace a user works in. Owners' own workspace comes first, then the oldest.
 * When CAs can join several workspaces (F13), this becomes "the one picked in the switcher".
 */
export async function findWorkspaceForUser(
  db: Database,
  userId: string,
): Promise<WorkspaceContext | null> {
  const [row] = await db
    .select({
      workspaceId: workspaces.id,
      workspaceName: workspaces.name,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(desc(sql`${workspaceMembers.role} = 'owner'`), asc(workspaceMembers.createdAt))
    .limit(1);
  return row ?? null;
}

/**
 * Return the user's workspace, creating one (with the user as owner) if they have none.
 * Called right after sign-up and again on every authenticated request, so a user whose
 * sign-up hook failed still ends up with exactly one workspace.
 *
 * Fast path is a plain read. Only when nothing exists do we take a per-user advisory lock,
 * re-check, then create: two concurrent first requests can't create two workspaces.
 */
export async function ensureWorkspace(
  db: Database,
  user: { id: string; name: string },
): Promise<WorkspaceContext> {
  const existing = await findWorkspaceForUser(db, user.id);
  if (existing) return existing;

  return db.transaction(async (tx) => {
    // Lock is released automatically at the end of the transaction.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"workspace:" + user.id}))`);

    const [again] = await tx
      .select({
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        role: workspaceMembers.role,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, user.id))
      .limit(1);
    if (again) return again;

    const [ws] = await tx
      .insert(workspaces)
      .values({ name: defaultWorkspaceName(user.name) })
      .returning({ id: workspaces.id, name: workspaces.name });
    if (!ws) throw new Error("workspace insert returned no row");

    await tx
      .insert(workspaceMembers)
      .values({ workspaceId: ws.id, userId: user.id, role: "owner" });
    return { workspaceId: ws.id, workspaceName: ws.name, role: "owner" as const };
  });
}
