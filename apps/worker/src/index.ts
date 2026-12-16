import { createExtractor } from "@billbuddy/ai";
import { createDb } from "@billbuddy/db";
import { createProducer, createRedis, QUEUES } from "@billbuddy/queue";
import { createStorage } from "@billbuddy/storage";
import { Queue } from "bullmq";
import { loadEnv, storageConfig } from "./config";
import type { Deps } from "./deps";
import { logger } from "./logger";
import { startWorkers } from "./workers";

const env = loadEnv();
const connection = createRedis(env.REDIS_URL);
const deps: Deps = {
  db: createDb(env.DATABASE_URL),
  storage: createStorage(storageConfig(env)),
  producer: createProducer(connection),
  // The SDK finds credentials itself: ANTHROPIC_API_KEY (production) or an `ant auth login` profile.
  extractBill: createExtractor(),
};

const workers = startWorkers(deps, connection);

// Upsert, so restarting (or running several workers) keeps exactly one hourly schedule.
const sweepQueue = new Queue(QUEUES.sweepUploads, { connection });
await sweepQueue.upsertJobScheduler(
  "hourly-sweep",
  { every: 60 * 60 * 1000 },
  { name: QUEUES.sweepUploads, data: {}, opts: { removeOnComplete: 100, removeOnFail: 100 } },
);

async function shutdown(signal: string) {
  logger.info({ signal }, "shutting down");
  // Let running jobs finish, then close connections.
  await Promise.all(workers.map((w) => w.close()));
  await Promise.all([sweepQueue.close(), deps.producer.close()]);
  deps.storage.destroy();
  await connection.quit();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
