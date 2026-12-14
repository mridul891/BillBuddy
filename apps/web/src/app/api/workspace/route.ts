import { handleRoute } from "@/server/http";
import { requireApiWorkspace } from "@/server/session";

/** The signed-in user's current workspace. 401 when signed out. */
export const GET = handleRoute(async () => {
  const ctx = await requireApiWorkspace();
  return Response.json({
    workspace: { id: ctx.workspaceId, name: ctx.workspaceName, role: ctx.role },
  });
});
