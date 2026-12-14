import { z } from "zod";
import { handleRoute } from "@/server/http";
import { requireApiWorkspace } from "@/server/session";
import { uploadDeps } from "@/server/upload-deps";
import { fileUrl } from "@/server/uploads";

type Ctx = { params: Promise<{ id: string }> };

/** A 5-minute signed link to the original file. */
export const GET = handleRoute<Ctx>(async (_req, { params }) => {
  const { workspaceId } = await requireApiWorkspace();
  const id = z.uuid().parse((await params).id);
  return Response.json(await fileUrl(uploadDeps, workspaceId, id));
});
