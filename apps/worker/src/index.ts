import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { logger } from "./logger";
import { QUEUES } from "./queues";
import { extractBill, type ExtractBillJob } from "./processors/extract-bill";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
// BullMQ needs maxRetriesPerRequest: null so blocking commands are not cut short.
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

const workers = [
  new Worker<ExtractBillJob>(QUEUES.extractBill, extractBill, { connection, concurrency: 4 }),
];

for (const worker of workers) {
  worker.on("ready", () => logger.info({ queue: worker.name }, "worker ready"));
  worker.on("failed", (job, err) =>
    logger.error({ queue: worker.name, jobId: job?.id, err: err.message }, "job failed"),
  );
}

async function shutdown(signal: string) {
  logger.info({ signal }, "shutting down");
  await Promise.all(workers.map((w) => w.close()));
  await connection.quit();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
