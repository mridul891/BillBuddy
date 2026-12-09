/** Queue names, one processor per queue. Shared with apps/web later via a package if needed. */
export const QUEUES = {
  extractBill: "extract-bill",
} as const;

/** Retries: 3 attempts with exponential backoff (see apps/worker/CLAUDE.md). */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2_000 },
  removeOnComplete: 1_000,
  removeOnFail: 5_000,
} as const;
