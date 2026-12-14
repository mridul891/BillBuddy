import { monthSchema } from "@billbuddy/core";
import { Queue, type JobsOptions } from "bullmq";
import { Redis } from "ioredis";
import { z } from "zod";

/**
 * Queue names and payloads, shared by the web app (producer) and the worker (consumer),
 * so both sides agree on the shape at compile time and the worker re-checks it at runtime.
 * Payloads carry ids only: never file bytes, bill contents or GSTINs.
 */
export const QUEUES = {
  processUpload: "process-upload",
  extractBill: "extract-bill",
  buildDownload: "build-download",
  sweepUploads: "sweep-uploads",
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

const uuid = z.uuid();

/** `jobRowId` is the row in the `jobs` table that tracks status for the UI; it is also the BullMQ job id. */
export const payloadSchemas = {
  [QUEUES.processUpload]: z.object({
    jobRowId: uuid,
    workspaceId: uuid,
    fileId: uuid,
    billId: uuid,
  }),
  [QUEUES.extractBill]: z.object({ jobRowId: uuid, workspaceId: uuid, billId: uuid }),
  [QUEUES.buildDownload]: z.object({ jobRowId: uuid, workspaceId: uuid, month: monthSchema }),
  [QUEUES.sweepUploads]: z.object({}),
} satisfies Record<QueueName, z.ZodType>;

export type Payload<Q extends QueueName> = z.infer<(typeof payloadSchemas)[Q]>;

/** 3 attempts, exponential backoff 2 s, 4 s (PRD non-functional; apps/worker/CLAUDE.md). */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2_000 },
  removeOnComplete: 1_000,
  removeOnFail: 5_000,
} as const satisfies JobsOptions;

/** BullMQ needs maxRetriesPerRequest: null so its blocking commands are not cut short. */
export function createRedis(url: string) {
  return new Redis(url, { maxRetriesPerRequest: null });
}

/**
 * Producer side. `enqueue` uses the jobs-table id as the BullMQ job id, so enqueueing the
 * same job twice (a retried request) is a no-op: BullMQ ignores a duplicate id.
 */
export function createProducer(
  connection: Redis,
  opts: {
    /** Redis key prefix. Tests use their own so they never touch a running dev worker's queues. */
    prefix?: string;
    jobOptions?: JobsOptions;
  } = {},
) {
  const queues = new Map<QueueName, Queue>();
  const queue = (name: QueueName) => {
    let q = queues.get(name);
    if (!q) {
      q = new Queue(name, {
        connection,
        prefix: opts.prefix,
        defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, ...opts.jobOptions },
      });
      queues.set(name, q);
    }
    return q;
  };

  return {
    prefix: opts.prefix,
    async enqueue<Q extends Exclude<QueueName, typeof QUEUES.sweepUploads>>(
      name: Q,
      data: Payload<Q>,
    ): Promise<void> {
      const parsed = payloadSchemas[name].parse(data) as Payload<Q>;
      await queue(name).add(name, parsed, { jobId: parsed.jobRowId });
    },
    queue,
    async close() {
      await Promise.all([...queues.values()].map((q) => q.close()));
    },
  };
}

export type Producer = ReturnType<typeof createProducer>;
