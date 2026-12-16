import { z } from "zod";
import { handleRoute } from "@/server/http";
import { requireApiWorkspace } from "@/server/session";
import { uploadDeps } from "@/server/upload-deps";
import { listBills } from "@/server/bills";
import { createBill } from "@/server/uploads";

const createBillSchema = z.object({ fileId: z.uuid() });

/** After the PUT: create the bill (`processing`) and queue its checks. 202: the work happens later. */
export const POST = handleRoute(async (req) => {
  const { workspaceId } = await requireApiWorkspace();
  const { fileId } = createBillSchema.parse(await req.json());
  return Response.json(await createBill(uploadDeps, workspaceId, fileId), { status: 202 });
});

/** Filters: month, category, status, q (vendor search), cursor (next page). */
export const GET = handleRoute(async (req) => {
  const { workspaceId } = await requireApiWorkspace();
  const query = Object.fromEntries(new URL(req.url).searchParams);
  return Response.json(await listBills(uploadDeps, workspaceId, query));
});
