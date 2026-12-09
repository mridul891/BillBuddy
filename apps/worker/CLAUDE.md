# apps/worker (Node + BullMQ)

- Package name: `@billbuddy/worker`. Deploys to Railway/Fly as a long-running process.
- One processor per queue in `src/processors/`: extract-bill, validate-bill, parse-statement, reconcile, build-export.
- Processors are idempotent: check current state first (e.g. bill already `ready` -> no-op), then write in a transaction.
- Retries: 3 attempts, exponential backoff. On final failure set bill `failed` with a short reason; never delete the file.
- Every LLM call goes through `@billbuddy/ai` and writes an `extraction_runs` row, success or failure.
- Check the workspace daily spend cap before each LLM call.
- Log with pino: job id, bill id, durations. Never log extracted fields or images.
