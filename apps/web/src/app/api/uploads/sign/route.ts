import { uploadRequestSchema } from "@billbuddy/core";
import { handleRoute } from "@/server/http";
import { requireApiWorkspace } from "@/server/session";
import { uploadDeps } from "@/server/upload-deps";
import { signUpload } from "@/server/uploads";

/** Validate the declared file and return a 5-minute URL to PUT it to. The bytes never pass through here. */
export const POST = handleRoute(async (req) => {
  const { workspaceId } = await requireApiWorkspace();
  const body = uploadRequestSchema.parse(await req.json());
  return Response.json(await signUpload(uploadDeps, workspaceId, body));
});
