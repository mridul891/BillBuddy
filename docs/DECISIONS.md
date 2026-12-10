# BillBuddy: Build Log and Architecture Decisions

This is the "why" companion to [PRD.md](PRD.md). The PRD says **what** we are building; this file records
**what was actually done, in what order, and why**, including the alternatives that were rejected.
Use it to re-trace the build, onboard someone, or answer "why did you do X?" in an interview.

How to use it:

- **Build log** (below) is a short timeline: one line per step, newest at the bottom.
- **Decisions** are numbered (D1, D2, ...). Each has Context, Decision, Why, Alternatives, and Trade-offs.
- Decisions are never deleted. If one is reversed, mark it `Superseded by Dn` and add the new one.

---

## Build log

| Date       | Step                                                                                                    | Decisions  |
| ---------- | ------------------------------------------------------------------------------------------------------- | ---------- |
| 2026-12-09 | Added Claude Code config (settings, hooks, skills, agents), CI workflow and MCP config                  | -          |
| 2026-12-09 | Scaffolded monorepo: `apps/web`, `apps/worker`, `packages/{core,db,ai,ui}` wired through Turborepo      | D1, D2, D4 |
| 2026-12-09 | Raised Node from 20 to 22                                                                               | D3         |
| 2026-12-09 | `packages/core`: paise money utils + typed errors, tests written first (24 tests)                       | D5, D6     |
| 2026-12-09 | `apps/worker`: BullMQ worker with stub `extract-bill` processor                                         | D7         |
| 2026-12-09 | `packages/ui`: shadcn/ui set up in the shared package; trimmed home page JS from 80.9 kB to 127 B       | D8         |
| 2026-12-09 | Switched package manager from pnpm to Bun                                                               | D9         |
| 2026-12-09 | Applied the "Tiesen" tweakcn theme; Geist fonts via `next/font`                                         | D10        |
| 2026-12-09 | `git init`, first commit, pushed to GitHub                                                              | -          |
| 2026-12-10 | CI green on GitHub (lint, typecheck, test)                                                              | -          |
| 2026-12-10 | Local infra up: Postgres + pgvector, Redis, S3 storage. Replaced MinIO with SeaweedFS                   | D11, D12   |
| 2026-12-10 | Started this decision log (docs/DECISIONS.md)                                                           | -          |
| 2026-12-10 | Drizzle schema (11 tables) + 2 migrations applied locally; FK rules and cascade tested in SQL           | D13-D18    |
| 2026-12-10 | F1: Better Auth (email; Google when keys set), workspace per user, session-scoped API, sign-in/up pages | D19-D25    |
| 2026-12-10 | Web DB tests on a separate `billbuddy_test` database; CI now runs Postgres                              | D24        |

---

## Decisions

### D1. Monorepo with Turborepo, one app per deployable

- **Context:** Two deployables (web on Vercel, worker on Railway/Fly) share types, Zod schemas, GST rules and the DB schema.
- **Decision:** One repo. `apps/*` are deployables, `packages/*` are shared libraries. Turborepo runs `dev`, `lint`, `typecheck`, `test` across all of them.
- **Why:** A change to a shared schema shows up in both apps in the same commit, and one `typecheck` catches every break. Turborepo caches results, so CI only redoes what changed.
- **Alternatives:** Two repos with a published shared package (slow: publish, bump, install for every change); one Next.js app that also runs jobs (serverless timeouts kill 30-second LLM calls).
- **Trade-offs:** More config files (one `package.json`/`tsconfig.json` per package).

### D2. Internal packages ship TypeScript source, no build step

- **Context:** `packages/core`, `db`, `ai`, `ui` need to be importable by both apps.
- **Decision:** Each package's `exports` points straight at `src/*.ts`. Next.js compiles them via `transpilePackages`; the worker runs them through `tsx`.
- **Why:** No `dist/` to rebuild, no watch processes, edits show up instantly in `bun run dev`. Go-to-definition lands in real source.
- **Alternatives:** Build each package with `tsup`/`tsc` (needed only when publishing to npm, which we never do).
- **Trade-offs:** Every consumer must be able to compile TypeScript. If the worker ever runs on plain `node`, it will need a bundling step at deploy time.

### D3. Node 22 instead of Node 20

- **Context:** The repo started with `.nvmrc` = 20. Vitest 5 requires Node 22.12+.
- **Decision:** Bumped `.nvmrc`, `engines` and the README to Node 22.
- **Why:** Node 20 reached end of life in April 2026 (no security fixes). Local machine already ran 22.
- **Alternatives:** Pin Vitest 3 to keep Node 20 (stays on an unsupported runtime and an old test runner).
- **Trade-offs:** None in practice; Vercel and Railway both support Node 22.

### D4. One shared ESLint flat config at the root

- **Decision:** `eslint.config.mjs` at the root (typescript-eslint, `no-explicit-any` as an error). `apps/web` extends it with the Next.js and React Hooks rules.
- **Why:** ESLint 9 looks upward for the nearest config, so packages need no file of their own. One place to change rules.
- **Alternatives:** A separate `packages/eslint-config` package (more ceremony than six packages need).

### D5. Money is integer paise, parsed from strings

- **Context:** Bills contain rupee amounts like `"1,234.50"`. GST checks compare totals to within Rs 1.
- **Decision:** Store and compute money as integer paise. `toPaise()` parses the digits of the string directly; `formatPaise()` formats with Indian grouping (`₹12,34,567.89`).
- **Why:** Floats can't represent most decimals exactly: `parseFloat("1.15") * 100` is `114.99999999999999`. Summing hundreds of line items in floats drifts and breaks "items + tax = total" checks.
- **Alternatives:** A decimal library (`decimal.js`): correct but slower and needs care at every boundary. Postgres `numeric`: still needs conversion in JS.
- **Trade-offs:** UI must convert at the edge. `Number.isSafeInteger` caps amounts at about Rs 90 trillion, which is fine.

### D6. Typed domain errors in `packages/core`

- **Decision:** `DomainError` with a `code` (`VALIDATION`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`) and subclasses. Route handlers map `code` to an HTTP status.
- **Why:** Core stays framework-free (no HTTP knowledge), and every API returns consistent status codes.

### D7. Worker: BullMQ on Redis, run with `tsx`

- **Decision:** One BullMQ `Worker` per queue (`extract-bill` first), 3 attempts with exponential backoff, pino logging, clean shutdown on SIGTERM. Dev runs `tsx watch`.
- **Why:** Extraction calls take up to ~30 s and must retry safely; BullMQ gives retries, backoff, concurrency and a job history on top of Redis we need anyway. Clean shutdown matters because Railway/Fly send SIGTERM on every deploy.
- **Alternatives:** Vercel background functions or cron (time limits, weaker retry control); a Postgres-based queue like pg-boss (one less service, but Redis is also needed for rate limits and caching).
- **Detail:** The ioredis connection uses `maxRetriesPerRequest: null`, which BullMQ requires for its blocking commands.

### D8. shadcn/ui lives in `packages/ui`

- **Decision:** `components.json` in both `apps/web` and `packages/ui`, so `bunx shadcn add <x>` run from `apps/web` writes components into the shared package. The theme CSS lives in `packages/ui/src/styles/globals.css`.
- **Why:** Any future app (admin, CA portal) reuses the same components and theme.
- **Gotcha found:** The shadcn CLI wrote `import { cn } from "cn"` and installed a separate `cn` package. Fixed to import the project's own `@billbuddy/ui/lib/utils` so there is one `cn()`. **Superseded by D25.**
- **Perf:** `experimental.optimizePackageImports` for `radix-ui` and `lucide-react` cut the home page JS from 80.9 kB to 127 B, because these packages re-export everything from one entry file.

### D9. Bun as the package manager (Node stays the runtime)

- **Decision:** Bun workspaces and `bun.lock` replace pnpm. Next.js, the worker (`tsx`) and Vitest still run on Node.
- **Why:** Bun installs are much faster. Keeping Node as the runtime means production (Vercel, Railway) behaves the same as local.
- **Alternatives:** Also run the worker and tests on Bun's runtime (`bun --watch`, `bun test`). Possible later, but it would make local differ from production and replace Vitest's API.
- **Gotcha:** Always `bun run test` / `bun run build`. Plain `bun test` and `bun build` are Bun's own test runner and bundler, not our scripts.

### D10. Design system: "Tiesen" theme from tweakcn, Geist fonts

- **Decision:** Applied the tweakcn theme via `bunx shadcn add <theme-url>`. It sets colors (light and dark), radius, shadows and letter-spacing as CSS variables. Geist and Geist Mono are loaded with `next/font/google` and wired into `--font-sans` / `--font-mono`.
- **Why:** CSS variables mean the whole app re-themes from one file. `next/font` self-hosts fonts at build time (no request to Google at runtime, no layout shift).
- **Not loaded:** the theme's serif font (Noto Serif Georgian) is for the Georgian alphabet and nothing uses it.

### D11. SeaweedFS instead of MinIO for local S3

- **Context:** `docker compose up` failed: `minio/minio` is no longer on Docker Hub. MinIO stopped publishing public community images; the Quay and Bitnami images were also unavailable.
- **Decision:** Use `chrislusf/seaweedfs` with its built-in S3 gateway, mapped to `localhost:9000` so `S3_ENDPOINT` didn't change. Credentials come from `docker/seaweedfs/s3.json` (dev-only keys, matching `.env.example`). The `bills` bucket is created with `weed shell`.
- **Why:** Actively maintained, open source, speaks the S3 API, so the app code is identical for SeaweedFS locally and Cloudflare R2 in production (both are just S3 endpoints).
- **Alternatives:** RustFS (newer, less proven); LocalStack (heavier, emulates all of AWS); building MinIO from source (maintenance burden).
- **Verified:** anonymous requests get `AccessDenied`; a signed request with the dev keys lists the `bills` bucket; a wrong key gets 403.
- **Trade-offs:** No MinIO web console on :9001. Bucket creation is a manual step for now; the upload feature should create it on startup if missing.

### D12. Stopped Homebrew Redis on the host

- **Context:** A Homebrew Redis was already listening on port 6379, which blocks the compose Redis.
- **Decision:** `brew services stop redis`. The project uses only the compose Redis.
- **Why:** One Redis per project, versioned in `docker-compose.yml`, so every machine gets the same version.
- **Undo:** `brew services start redis` (then stop the compose Redis first).

### D13. Week 1 tables only; `workspace_id` on every tenant table

- **Context:** The PRD data model also lists bank statements, Telegram links and agent views.
- **Decision:** The first migration has only what Week 1 uses: Better Auth tables, workspaces, members, files, bills, bill items, extraction runs, corrections. The rest arrives with its feature (F8, F9, F10).
- **Why:** Each table lands together with the code that uses it, so its shape is driven by a real query instead of a guess.
- **Also:** Child tables (`bill_items`, `corrections`, `extraction_runs`) carry `workspace_id` even though it is reachable through `bills`. Every tenant query filters on one column, and the future read-only agent views can't leak another workspace's rows through a missed join.
- **Trade-offs:** A little redundant data; code must set `workspace_id` consistently on child rows.

### D14. Better Auth tables generated by its CLI, not hand-written

- **Decision:** `packages/db/src/schema/auth.ts` is generated with `bunx auth generate` and marked "do not edit".
- **Why:** Better Auth reads and writes these tables itself; any mismatch fails at runtime, not at compile time.
- **Gotcha found:** The CLI moved from `@better-auth/cli` (stuck at 1.4) to the `auth` package (matches better-auth 1.7). Bun installs each workspace in isolation, so the CLI has to run from `apps/web`, where `better-auth` is installed. It was run against a throwaway config; F1 re-runs it against the real one.
- **Trade-offs:** Its timestamps are `timestamp` without time zone while ours are `timestamptz`. Left as generated (hand edits would be overwritten); Better Auth only uses them for expiry.

### D15. LLM cost stored in millipaise (`cost_millipaise`), not paise

- **Context:** PRD and CLAUDE.md said `cost_paise`. A cheap vision call costs about 3 paise.
- **Decision:** `extraction_runs.cost_millipaise bigint` (1/1000 paise). Divide by 1000 for paise.
- **Why:** Whole paise would round away up to 0.5 paise per call, about 15% at this size, and the daily spend cap (a SUM over many calls) would drift. Millipaise stays an exact integer, consistent with "never floats".
- **Alternatives:** `numeric` (exact, but the driver returns strings and every sum needs conversion); fractional paise as a float (breaks the money rule).
- **Note:** Ledger money (bill amounts) stays in paise. This is only for our own API cost metrics.

### D16. Tax rate in basis points, quantity as exact decimal

- **Decision:** `bill_items.gst_rate_bp integer` (1800 = 18%). `qty numeric(12,3)`.
- **Why:** GST rates like 0.25% and 3% need fractions; basis points keep them integers, so tax math never touches floats. Quantities can be fractional (2.5 kg) and aren't money, so an exact decimal fits; the driver returns it as a string, which forces explicit parsing.

### D17. Foreign-key delete rules

- **Decision:**
  - Everything under a workspace is `ON DELETE CASCADE` from `workspaces`, so "delete my data" is one statement.
  - `bills.file_id` is `NO ACTION` (the default) and unique.
  - `corrections.user_id` is `SET NULL`, so the edit history survives a user leaving.
  - `files (workspace_id, sha256)` is unique.
- **Why NO ACTION and not RESTRICT:** Both stop you deleting a file that still has a bill. But RESTRICT is checked immediately, in the middle of a cascade: deleting a workspace would fail when it reached a file whose bill hadn't been removed yet. NO ACTION is checked at the end of the statement, after the cascade has removed the bills. Caught in SQL review, before the first migrate.
- **Why one bill per file:** makes "create bill for this upload" idempotent. A retried request can't create a second bill.
- **Why unique file hash:** the same photo uploaded twice is rejected before it costs an LLM call.
- **Not unique:** `(workspace_id, vendor_gstin, invoice_no)` is only an index. A duplicate invoice should go to review, not fail the insert.
- **Verified (2026-12-10, rolled-back transaction):** deleting a file with a bill errors; a duplicate hash errors; deleting a workspace leaves 0 files, bills, items and runs.

### D18. Extensions in a hand-written first migration; generated SQL is never reformatted

- **Decision:** `0000_extensions.sql` (custom) runs `CREATE EXTENSION IF NOT EXISTS` for `pg_trgm` and `vector`; `0001_init.sql` is generated. `packages/db/drizzle/` is in `.prettierignore`.
- **Why:** drizzle-kit doesn't emit `CREATE EXTENSION`, and the trigram index in 0001 needs `pg_trgm` to exist first. Prettier (run by the format hook) would rewrite the snapshot JSON, and applied migrations must stay byte-identical.
- **Process note:** The init migration was regenerated once (for D17) before it had ever been applied or committed. After the first apply, migrations are never edited, only added.

### D19. Workspace created right after sign-up, with a self-healing fallback

- **Decision:** Better Auth's `databaseHooks.user.create.after` calls `ensureWorkspace()`, which creates a workspace with the user as owner. Every authenticated request also calls `ensureWorkspace()`.
- **Why the fallback:** The hook runs after the user row is saved. If it failed (DB blip), the user would exist with no workspace and every page would break. Calling the same idempotent function on each request repairs that automatically.
- **Why an advisory lock:** The fast path is a plain read. Only when no workspace exists does it take `pg_advisory_xact_lock` keyed on the user id, re-check, then create. Without the lock, two simultaneous first requests could both see "none" and create two workspaces. Tested: 10 concurrent calls create exactly one.
- **Alternatives:** A unique constraint on `workspace_members.user_id` (would block CAs belonging to many workspaces, F13); creating the workspace inside Better Auth's own transaction (not exposed by its hooks).
- **Which workspace:** Owners' own workspace first, then the oldest. F13 will add a switcher.

### D20. `workspaceId` comes only from the session

- **Decision:** `getRequestContext()` in `apps/web/src/server/session.ts` is the only source of `workspaceId`. Pages call `requireWorkspace()` (redirects to /sign-in), route handlers call `requireApiWorkspace()` (throws `UnauthenticatedError`). `handleRoute()` turns typed errors into JSON with the status from `toHttpStatus()` in core.
- **Why:** Tenant isolation can't depend on every handler remembering to check a client-supplied id. If the id never comes from the client, it can't be forged.
- **Also:** The sign-up Zod schema runs on the server too, in a Better Auth `before` hook on `/sign-up/email`. The form's check is only for instant feedback.
- **Verified:** route test where two users each get only their own workspace; 401 with no cookie and with a forged cookie.

### D21. Root `.env` loaded by `env.ts` with `process.loadEnvFile`

- **Context:** Next.js only reads `.env` files from `apps/web`; ours is at the repo root (shared with the worker and drizzle-kit).
- **Decision:** `apps/web/src/server/env.ts` calls Node's `process.loadEnvFile("../../.env")` before validating with Zod. Node never overrides variables that are already set, so Vercel/CI values win.
- **What didn't work (worth knowing):**
  - `loadEnvConfig` from `@next/env` in `next.config.ts`: Next resets `process.env` to its startup snapshot when it reloads env files, wiping the values. Even `updateInitialEnv` didn't survive Turbopack's server module evaluation.
  - `@next/env` is CommonJS: a named import breaks under native ESM (Vitest), while a default import breaks in `next.config.ts` (which Next compiles to CommonJS).
- **Alternatives:** A symlink `apps/web/.env -> ../../.env` (every developer has to create it; breaks on Windows); `dotenv-cli` wrapping `next dev` (one more dependency).

### D22. No email verification or password reset yet

- **Decision:** `requireEmailVerification: false`; no reset flow.
- **Why:** Both need an email provider, and the stack doesn't have one yet. Blocking F1 on choosing one would delay every later feature.
- **Risk:** Someone can sign up with an email they don't own. Acceptable for a pre-launch build with no shared data between users; must be fixed before onboarding real users (Week 3).

### D23. Middleware is an optimistic redirect; sign-in hardening

- **Decision:** `middleware.ts` only checks that a session cookie exists on `/app/*` and redirects to `/sign-in?next=...` if not. Pages still verify the session against the database.
- **Why:** Middleware runs on every request; a DB lookup there would add latency everywhere. A forged cookie passes middleware but fails `requireWorkspace()`.
- **Open-redirect guard:** `safeNextPath()` only allows paths starting with a single `/` (so `//evil.com` and `/\evil.com`, which browsers treat as other hosts, fall back to `/app`). Unit-tested.
- **No account probing:** sign-in shows the same "Email or password is incorrect" for unknown email and wrong password.

### D24. Database tests: real Postgres, separate test database, also in CI

- **Decision:** `apps/web` Vitest tests run against `billbuddy_test` (same server, `_test` suffix). A global setup creates it if missing and runs migrations via `@billbuddy/db/migrate`. CI runs a `pgvector/pgvector:pg16` service. Turbo's `test` task passes `DATABASE_URL` and auth vars through (Turbo 2 strips undeclared env vars).
- **Why:** The F1 risks (concurrency, FK cascades, cookie handling) only show up against a real database. A mocked DB would have passed even with the race condition.
- **Detail:** `ensureDatabase` and `runMigrations` live in `packages/db` because Bun's isolated installs don't let `apps/web` import `postgres` directly. A separate entry point (`@billbuddy/db/migrate`) keeps the migrator out of app bundles.
- **Trade-offs:** `bun run test` needs `docker compose up -d` locally. Test files run one at a time because they share one database.

### D25. Use shadcn's `cn` package (supersedes part of D8)

- **Context:** Every `bunx shadcn add` writes `import { cn } from "cn"` and adds the `cn` package, regardless of the `utils` alias. Rewriting imports after each add doesn't scale.
- **Decision:** Keep the `cn` package (shadcn's own compiled drop-in for clsx + tailwind-merge). `@billbuddy/ui/lib/utils` re-exports it. Removed `clsx` and `tailwind-merge`.
- **Why:** Work with the tool instead of against it; one implementation either way.
