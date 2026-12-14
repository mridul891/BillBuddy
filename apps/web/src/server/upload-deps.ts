import "server-only";
import { db } from "./db";
import { getProducer, getStorage } from "./infra";
import type { UploadDeps } from "./uploads";

/** Real clients for route handlers. Getters, so a route only connects to what it uses. */
export const uploadDeps: UploadDeps = {
  db,
  get storage() {
    return getStorage();
  },
  get producer() {
    return getProducer();
  },
};
