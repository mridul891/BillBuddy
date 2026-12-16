import { NotFoundError } from "@billbuddy/core";
import { z } from "zod";
import { getBill, updateBill } from "@/server/bills";
import { handleRoute } from "@/server/http";
import { requireApiWorkspace } from "@/server/session";
import { uploadDeps } from "@/server/upload-deps";

type Ctx = { params: Promise<{ id: string }> };

/** A malformed id can't be one of this workspace's bills: same 404 as someone else's bill. */
async function billId(params: Ctx["params"]) {
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) throw new NotFoundError("Bill not found");
  return parsed.data;
}

/** The bill, its items, failed checks, low-confidence fields and a 5-minute file link. */
export const GET = handleRoute<Ctx>(async (_req, { params }) => {
  const { workspaceId } = await requireApiWorkspace();
  return Response.json(await getBill(uploadDeps, workspaceId, await billId(params)));
});

/** Save a review: corrections are recorded, the bill is re-checked, status recomputed. */
export const PATCH = handleRoute<Ctx>(async (req, { params }) => {
  const { workspaceId, userId } = await requireApiWorkspace();
  const id = await billId(params);
  return Response.json(await updateBill(uploadDeps, { workspaceId, userId }, id, await req.json()));
});
