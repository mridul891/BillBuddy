import { z } from "zod";
import { handleRoute } from "@/server/http";
import { requireApiWorkspace } from "@/server/session";
import { uploadDeps } from "@/server/upload-deps";
import { createBill, listBills } from "@/server/uploads";

const createBillSchema = z.object({ fileId: z.uuid() });

/** After the PUT: create the bill (`processing`) and queue its checks. 202: the work happens later. */
export const POST = handleRoute(async (req) => {
  const { workspaceId } = await requireApiWorkspace();
  const { fileId } = createBillSchema.parse(await req.json());
  return Response.json(await createBill(uploadDeps, workspaceId, fileId), { status: 202 });
});

export const GET = handleRoute(async () => {
  const { workspaceId } = await requireApiWorkspace();
  return Response.json({ bills: await listBills(uploadDeps, workspaceId) });
});
