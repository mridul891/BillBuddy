import { downloadRequestSchema } from "@billbuddy/core";
import { handleRoute } from "@/server/http";
import { requireApiWorkspace } from "@/server/session";
import { uploadDeps } from "@/server/upload-deps";
import { startDownload } from "@/server/uploads";

/** Start zipping a month's originals; poll GET /api/jobs/:id for the link. */
export const POST = handleRoute(async (req) => {
  const { workspaceId } = await requireApiWorkspace();
  const { month } = downloadRequestSchema.parse(await req.json());
  return Response.json(await startDownload(uploadDeps, workspaceId, month), { status: 202 });
});
