import { z } from "zod";
import { handleRoute } from "@/server/http";
import { requireApiWorkspace } from "@/server/session";
import { uploadDeps } from "@/server/upload-deps";
import { getJob } from "@/server/uploads";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handleRoute<Ctx>(async (_req, { params }) => {
  const { workspaceId } = await requireApiWorkspace();
  const id = z.uuid().parse((await params).id);
  return Response.json(await getJob(uploadDeps, workspaceId, id));
});
