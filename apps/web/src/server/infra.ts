import "server-only";
import { createProducer, createRedis, type Producer } from "@billbuddy/queue";
import { createStorage, type Storage } from "@billbuddy/storage";
import { z } from "zod";
import "./env"; // loads the root .env before we read process.env below

// Storage and Redis are only needed by upload routes, so they're parsed on first use instead of
// in env.ts: a missing S3 key breaks uploads with a clear error, not the landing page.
const infraSchema = z.object({
  REDIS_URL: z.url().default("redis://localhost:6379"),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
});

// One client each, reused across dev hot reloads (like the DB pool in db.ts).
const g = globalThis as unknown as { billbuddyStorage?: Storage; billbuddyProducer?: Producer };

const infraEnv = () => {
  const parsed = infraSchema.safeParse(process.env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Storage/queue env not set: ${missing}. See .env.example.`);
  }
  return parsed.data;
};

export function getStorage(): Storage {
  if (!g.billbuddyStorage) {
    const e = infraEnv();
    g.billbuddyStorage = createStorage({
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      bucket: e.S3_BUCKET,
      accessKeyId: e.S3_ACCESS_KEY_ID,
      secretAccessKey: e.S3_SECRET_ACCESS_KEY,
    });
  }
  return g.billbuddyStorage;
}

export function getProducer(): Producer {
  g.billbuddyProducer ??= createProducer(createRedis(infraEnv().REDIS_URL));
  return g.billbuddyProducer;
}
