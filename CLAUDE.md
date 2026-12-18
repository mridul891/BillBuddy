# BillBuddy

AI bookkeeping copilot for Indian freelancers and small shops. Users upload bill photos/PDFs (web or Telegram); a worker extracts vendor, GSTIN, line items and GST split with a vision LLM, validates it with plain code, reconciles against bank statements, and exports a monthly summary for their CA.

Full PRD and architecture: @docs/PRD.md
Build log and decision records (what was done, why, alternatives): @docs/DECISIONS.md

## Status

Day 5. Deploy config ready, not yet deployed (D48-D50): Vercel (web, `sin1`), Neon (pooled URL for web, direct for worker), Railway (worker Docker image with migrations as pre-deploy, plus Redis), R2; steps in README "Deploy". F5 + F6 done (D45-D47): review page `/app/bills/[id]` (bill beside the form, low-confidence highlights, corrections per field, re-validation, accept-as-printed) and the bills list with URL filters, vendor search and paging. F3 + F4 done (D40-D44): `extract-bill` reads the bill with Claude Haiku 5.5, validates it with GST rules in `packages/core` (GSTIN checksum, totals, tax split, dates, duplicates), escalates once to Opus 5.5, logs every call in `extraction_runs`, respects the daily spend cap, and sets `ready` / `needs_review`. F2 upload done (D34-D38): browser PUTs to R2/SeaweedFS via signed URL, `POST /api/bills` creates the bill and queues `process-upload` (verify) -> `extract-bill`, month zips via `build-download`, hourly `sweep-uploads`; status in the `jobs` table. Tests need Docker up (Postgres, Redis, SeaweedFS). Local infra up (Docker Compose), CI green. Drizzle schema (Week 1 tables) migrated locally. F1 done: Google-only sign-in (D26; needs `GOOGLE_CLIENT_ID`/`SECRET` in `.env`), workspace per user, `requireWorkspace()` / `requireApiWorkspace()` in apps/web/src/server/session.ts. `bun run test` needs Docker up (web DB tests use `billbuddy_test`). Monorepo scaffolded: Web pages: landing (autosend-style look D30, Space Grotesk + DM Sans D32, stageshow bento D33) with a live bill demo, `/sign-in`, `/app` shell with bills empty state, 404, error. Motion tokens in packages/ui globals.css (D27). Design skills are gitignored; restore with `npx skills install` (D28). `packages/core` has money utils, typed errors and the GST rules; `packages/ui` is a shell. Internal packages ship TS source (no build step). Work follows the week plan in docs/PRD.md. Feature IDs (F1..F14) refer to the PRD table.

## Architecture (one line each)

- `apps/web` - Next.js 15 App Router on Vercel. UI, auth (Better Auth), route handlers, ask-your-books agent. Never calls the LLM for extraction.
- `apps/worker` - Node service on Railway (Docker image, `railway.json`). BullMQ processors: `process-upload`, `extract-bill`, `build-download`, `sweep-uploads`; later `validate-bill`, `parse-statement`, `reconcile`, `build-export`.
- `packages/core` - pure TypeScript: Zod schemas, GST validation, money utils, matching logic. No I/O, no framework imports.
- `packages/db` - Drizzle schema, migrations, read-only agent views.
- `packages/ai` - versioned prompts, extraction calls (Anthropic SDK, D40), agent tools, model config.
- `packages/ui` - shared shadcn/ui components.
- `packages/storage` - S3 client for R2 (SeaweedFS locally): signed PUT/GET, head, get, streamed upload.
- `packages/queue` - BullMQ queue names, Zod job payloads, default retry options, producer.
- `evals/` - labeled bills + `run_eval.py` (Python).

Flow: browser uploads straight to R2 via signed URL -> `POST /api/bills` enqueues `process-upload` (size, magic bytes, sha256) -> `extract-bill` -> worker extracts, logs `extraction_runs`, validates -> bill becomes `ready` or `needs_review`.

## Commands

```bash
bun install
docker compose up -d        # postgres+pgvector, redis, seaweedfs (S3 on :9000)
bun run dev                    # all apps via turbo
bun run lint && bun run typecheck && bun run test
bun --filter @billbuddy/db db:generate   # after schema changes
bun --filter @billbuddy/db db:migrate
python evals/run_eval.py    # extraction accuracy report
```

Bun is the package manager only; Next.js, the worker (tsx) and Vitest run on Node. Always use `bun run test` / `bun run build`: plain `bun test` and `bun build` are Bun's own test runner and bundler, not our scripts.

## Rules that matter

- **Money is integer paise (`bigint`/`number` of paise). Never floats.** Convert only at the UI edge.
- Every DB query is scoped by `workspace_id` taken from the session, never from the request body.
- GST and matching logic lives in `packages/core` as pure functions with unit tests. Write the test first for any tax rule.
- The LLM reads the bill; code decides whether to trust it. Never "fix" a validation failure by loosening validation.
- Prompts are versioned files (`packages/ai/prompts/extract.v1.ts`). Changing a prompt = new version file, never edit a used version in place.
- Every LLM call writes an `extraction_runs` row (model, prompt_version, tokens, cost_millipaise, latency_ms). LLM cost is in millipaise (1/1000 paise), see D15.
- Jobs must be idempotent: running one twice gives the same result.
- No bill contents, images or GSTINs in logs, Sentry or Langfuse payloads. IDs and counts only.
- Ask-your-books agent: SELECT only on `v_bills` / `v_bill_items`, parsed with a SQL parser, LIMIT 200, 5s timeout, workspace id set server-side.

## Code style

- TypeScript strict. No `any`; use `unknown` + Zod parse at boundaries.
- Server Actions for simple form saves; Route Handlers for everything the worker, bot or uploads touch.
- Named exports. Files kebab-case. React components PascalCase.
- Errors: throw typed errors from `packages/core/errors.ts`; route handlers map them to HTTP codes.
- Keep components small; data fetching in server components, interactivity in client components.

## Working with me

- I am building this to learn and to show in interviews. Before writing a big chunk, give a short plan and wait for my OK.
- Explain non-obvious decisions in 1-2 lines (why this approach, what the trade-off is).
- Prefer small commits that each do one thing. Use conventional commit messages.
- After finishing a task, tick it off in the week checklist in docs/PRD.md.
- Keep docs/DECISIONS.md current: add a Build log row for every step taken, and a numbered decision (Context, Decision, Why, Alternatives, Trade-offs) for every non-obvious choice or workaround. Never delete a decision; mark it superseded.
