import "server-only";
import { UnauthenticatedError } from "@billbuddy/core";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { db } from "./db";
import { ensureWorkspace, type WorkspaceContext } from "./workspace";

export type RequestContext = WorkspaceContext & {
  userId: string;
  userName: string;
  userEmail: string;
  /** Google profile photo URL, if any. */
  userImage: string | null;
};

// cache(): one session lookup per request, however many components ask.
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/**
 * The ONLY source of workspaceId: the signed-in user's session. Never read it from a request
 * body, query string or header. Returns null when signed out.
 */
export const getRequestContext = cache(async (): Promise<RequestContext | null> => {
  const session = await getSession();
  if (!session) return null;
  const ws = await ensureWorkspace(db, session.user);
  return {
    ...ws,
    userId: session.user.id,
    userName: session.user.name,
    userEmail: session.user.email,
    userImage: session.user.image ?? null,
  };
});

/** For pages: signed-out visitors go to /sign-in. */
export async function requireWorkspace(): Promise<RequestContext> {
  const ctx = await getRequestContext();
  if (!ctx) redirect("/sign-in");
  return ctx;
}

/** For route handlers: signed-out requests get a 401 (via handleRoute). */
export async function requireApiWorkspace(): Promise<RequestContext> {
  const ctx = await getRequestContext();
  if (!ctx) throw new UnauthenticatedError();
  return ctx;
}
