# apps/worker (Node + BullMQ)

- Package name: `@billbuddy/worker`. Deploys to Railway/Fly as a long-running process.
- One processor per queue in `src/processors/`: process-upload, extract-bill, build-download, sweep-uploads (later: validate-bill, parse-statement, reconcile, build-export). Queue names and Zod payloads live in `@billbuddy/queue`; wire new ones in `src/workers.ts`.
- Wrap processors in `tracked()` (`src/tracking.ts`) so the `jobs` row mirrors BullMQ (queued/active/succeeded/failed). Throw `PermanentJobError` for failures a retry can't fix; its message is shown to users, so keep it short and free of bill data.
- Payloads carry ids only. Read bytes from storage (`@billbuddy/storage`), never from Redis.
- Processors are idempotent: check current state first (e.g. bill already `ready` -> no-op), then write in a transaction.
- Retries: 3 attempts, exponential backoff. On final failure set bill `failed` with a short reason; never delete the file.
- Every LLM call goes through `@billbuddy/ai` and writes an `extraction_runs` row, success or failure.
- Check the workspace daily spend cap (sum of today's `extraction_runs.cost_millipaise`, India day) before each LLM call.
- `Deps.extractBill` is the LLM call; tests inject `test/fake-extractor.ts` so they never hit the API.
- Log with pino: job id, bill id, durations. Never log extracted fields or images.
