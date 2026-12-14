import { QUEUES } from "@billbuddy/queue";
import { Worker } from "bullmq";
import type { Redis } from "ioredis";
import type { Deps } from "./deps";
import { logger } from "./logger";
import { createBuildDownload } from "./processors/build-download";
import { createExtractBill } from "./processors/extract-bill";
import { createProcessUpload } from "./processors/process-upload";
import { createSweepUploads } from "./processors/sweep-uploads";

/** One Worker per queue. Shared by the service entry point and the integration tests. */
export function startWorkers(deps: Deps, connection: Redis, prefix?: string) {
  const opts = { connection, prefix };
  // Concurrency per queue: verification is light; extraction waits on the LLM; zips are heavy.
  const workers = [
    new Worker(QUEUES.processUpload, createProcessUpload(deps), { ...opts, concurrency: 8 }),
    new Worker(QUEUES.extractBill, createExtractBill(deps), { ...opts, concurrency: 4 }),
    new Worker(QUEUES.buildDownload, createBuildDownload(deps), { ...opts, concurrency: 1 }),
    new Worker(QUEUES.sweepUploads, createSweepUploads(deps), { ...opts, concurrency: 1 }),
  ];
  for (const worker of workers) {
    worker.on("ready", () => logger.info({ queue: worker.name }, "worker ready"));
    // Error names only: messages from storage or the DB could echo request data.
    worker.on("error", (err) =>
      logger.error({ queue: worker.name, err: err.name }, "worker error"),
    );
  }
  return workers;
}
