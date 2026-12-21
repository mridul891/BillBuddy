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

| Date       | Step                                                                                                             | Decisions  |
| ---------- | ---------------------------------------------------------------------------------------------------------------- | ---------- |
| 2026-12-09 | Added Claude Code config (settings, hooks, skills, agents), CI workflow and MCP config                           | -          |
| 2026-12-09 | Scaffolded monorepo: `apps/web`, `apps/worker`, `packages/{core,db,ai,ui}` wired through Turborepo               | D1, D2, D4 |
| 2026-12-09 | Raised Node from 20 to 22                                                                                        | D3         |
| 2026-12-09 | `packages/core`: paise money utils + typed errors, tests written first (24 tests)                                | D5, D6     |
| 2026-12-09 | `apps/worker`: BullMQ worker with stub `extract-bill` processor                                                  | D7         |
| 2026-12-09 | `packages/ui`: shadcn/ui set up in the shared package; trimmed home page JS from 80.9 kB to 127 B                | D8         |
| 2026-12-09 | Switched package manager from pnpm to Bun                                                                        | D9         |
| 2026-12-09 | Applied the "Tiesen" tweakcn theme; Geist fonts via `next/font`                                                  | D10        |
| 2026-12-09 | `git init`, first commit, pushed to GitHub                                                                       | -          |
| 2026-12-10 | CI green on GitHub (lint, typecheck, test)                                                                       | -          |
| 2026-12-10 | Local infra up: Postgres + pgvector, Redis, S3 storage. Replaced MinIO with SeaweedFS                            | D11, D12   |
| 2026-12-10 | Started this decision log (docs/DECISIONS.md)                                                                    | -          |
| 2026-12-10 | Drizzle schema (11 tables) + 2 migrations applied locally; FK rules and cascade tested in SQL                    | D13-D18    |
| 2026-12-10 | F1: Better Auth (email; Google when keys set), workspace per user, session-scoped API, sign-in/up pages          | D19-D25    |
| 2026-12-10 | Web DB tests on a separate `billbuddy_test` database; CI now runs Postgres                                       | D24        |
| 2026-12-10 | Sign-in is Google only: email/password removed, sign-up page deleted, tests use Better Auth `testUtils`          | D26        |
| 2026-12-10 | Installed 5 design skill packs (gitignored, pinned in `skills-lock.json`)                                        | D28        |
| 2026-12-10 | Motion tokens + entrance/dropdown/press animations in `packages/ui`                                              | D27        |
| 2026-12-10 | Pages: landing (live bill demo), Google sign-in, app shell with avatar menu, bills empty state, 404, error       | D28, D29   |
| 2026-12-10 | Three parallel reviews (interface, motion, viewport) and their fixes                                             | D31        |
| 2026-12-10 | Restyled landing, sign-in and 404 after autosend.com: paper ground, hairline panels, serif display               | D30        |
| 2026-12-10 | Fonts: Space Grotesk headings/buttons + DM Sans body, app-wide, after notyetlaunched.xyz                         | D32        |
| 2026-12-10 | Landing #02 rebuilt as a stageshow bento (hero checks tile, stat, component, object, collection)                 | D33        |
| 2026-12-14 | F2: core upload rules test-first (magic bytes, 10 MB, sha256, months); `@billbuddy/storage`, `@billbuddy/queue`  | D34, D39   |
| 2026-12-14 | Migration 0002: `files.status`, `files.original_name`, `jobs` table (generated, applied to test DBs)             | D36, D37   |
| 2026-12-14 | Worker: process-upload, extract-bill (stub), build-download, sweep-uploads, all tracked in `jobs`                | D35-D38    |
| 2026-12-14 | Web: sign, bills, file URL, downloads and jobs routes; `/app` upload with progress, list with polling            | D34, D37   |
| 2026-12-14 | Integration tests on real Postgres, Redis and SeaweedFS (103 tests in total); CI runs Redis and S3               | D39        |
| 2026-12-14 | Chose Claude via the Anthropic SDK for extraction (Haiku 5.5 first, Opus 5.5 on escalation)                      | D40        |
| 2026-12-14 | F4: GST rules in `packages/core`, tests first: GSTIN checksum, totals, tax split, rates, dates (202 tests)       | D41        |
| 2026-12-14 | `packages/ai`: extraction schema, prompt `extract.v1`, `createExtractor`, cost in millipaise (21 tests)          | D40, D44   |
| 2026-12-14 | Worker: real `extract-bill` with escalation, duplicate check, daily spend cap, HEIC -> JPEG, 1600 px resize      | D42, D43   |
| 2026-12-14 | Extraction integration tests with a scripted fake model (no API calls); bills list shows vendor and total        | D42        |
| 2026-12-16 | F5 core, tests first: edit schema, `normalizeEdit`, `diffBill`, `reviewedStatus`, list query, `indiaToday`       | D45        |
| 2026-12-16 | F5 API: `GET`/`PATCH /api/bills/:id` with corrections, re-validation, 409 on stale edits; shared duplicate query | D45, D46   |
| 2026-12-16 | F5 review page: bill beside the form, low-confidence highlights, live sums, accept-as-printed, next bill         | D45, D47   |
| 2026-12-16 | F6 list: filters in the URL, vendor search, keyset paging, review banner; checked in the browser at 1024 and 375 | D47        |
| 2026-12-18 | Deploy plan on free tiers: Vercel Hobby, Neon Free, Railway (worker + Redis), R2; Vercel chosen over Workers     | D49        |
| 2026-12-18 | DB client: no prepared statements behind Neon's pooler, idle connections closed after 20 s; small pool on Vercel | D48        |
| 2026-12-18 | Worker Dockerfile + `railway.json` (migrations as the pre-deploy step); CI builds and smoke-starts the image     | D50        |
| 2026-12-18 | README Deploy section: per-service steps and env table                                                           | D48-D50    |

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

### D22. No email verification or password reset yet (superseded by D26)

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

### D26. Sign in with Google only (supersedes D22)

- **Context:** The owner wants one sign-in method: Google. D22 left a risk open (anyone could sign up with an email they don't own) that needed an email provider to close.
- **Decision:** `emailAndPassword.enabled: false`; Google is the only provider. `/sign-up` is gone: the first Google sign-in creates the user, and the `user.create.after` hook creates their workspace (D19). The sign-in page says so. Google keys are optional in development (the page shows a setup note) and required in production (env refine).
- **Why:** Google has already verified the email, so D22's risk disappears without an email provider, and there is no password to store, reset or leak. One button is also the simplest first screen for the target users, who all have a Google account on their phone.
- **Alternatives:** Keep email + Google (more code, still needs an email provider for verification and resets). Magic links (needs an email provider).
- **Trade-offs:** Users without a Google account can't sign up. Tests can't do a real OAuth round trip, so they use Better Auth's `testUtils` plugin (loaded only when `NODE_ENV=test`) to create a user and a session cookie directly; a test proves `signUpEmail` is rejected. A real Google login has to be checked by hand once keys are set.

### D27. Motion tokens in one place

- **Context:** The transitions.dev and Emil Kowalski skills set a craft bar for motion: one ease-out curve, short durations, a press response, menus that grow from their trigger, and nothing moving for reduced-motion users.
- **Decision:** CSS custom properties at the bottom of `packages/ui/src/styles/globals.css` (`--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`, dropdown 250 ms open from scale 0.97, 150 ms close to 0.99, 600 ms entrance rising 8 px), with small classes (`t-dropdown`, `t-enter`, `t-swap`, ...) and one `prefers-reduced-motion` block that turns them all off. Buttons transition only colour, border, shadow and transform (not `all`) and press to 0.97.
- **Why:** Timing lives in one file, so it stays consistent and is tuned once. Transitioning named properties avoids animating layout.
- **Alternatives:** tw-animate-css classes as shadcn ships them (different curves per component); Framer Motion (a runtime dependency for effects CSS handles).
- **Trade-offs:** Our own small class names to learn. Anything new must use the tokens or it drifts.

### D28. Design skills: installed locally, not committed; hero demo built, not vendored (layout part superseded by D30)

- **Context:** Five skill packs were installed with `npx skills add` (emilkowalski, transitions.dev, stageshow, taste-skill, jakubkrehel): 42 skills, 44 MB, 2,202 files. The taste-skill has no licence file; stageshow is MIT but its kit (155 files) bundles third-party brands.
- **Decision:** `.claude/skills/*` is gitignored except our own five skills; `skills-lock.json` is committed so `npx skills install` restores the same versions. We follow the skills' rules (copy, layout, motion, demo craft) and run their checkers locally, but copy none of their assets into `apps/`. The hero demo (`components/landing/bill-demo.tsx`) is our own component built to the stageshow method: a few real strings, a window bled off the stage, 4 beats in an 8 s loop per bill, values that change in place, a finished poster frame for SSR and reduced motion, a pause button, and it stops when offscreen. The landing follows the taste-skill layout (one section per screen, one `.wrap`, 12-column split lines) in a scoped `landing.css`.
- **Why:** Keeps the repo small and free of unlicensed or brand-bearing files, while still getting the skills' guidance and checks.
- **Alternatives:** Commit the skills (44 MB of third-party files); vendor the stageshow kit (licence and brand issues, far more than one demo needs).
- **Trade-offs:** A fresh clone needs `npx skills install` before the skills work. The taste gate was run against the dev server: 3 rounds, 41 failures down to 4, with 3 waivers (no kit "moment", CSS hero entrance instead of the kit's `motion.js`, Next.js dev overlay). The gate only fingerprints `src/` at the project root, so it has to be started from `apps/web` in this monorepo.

### D29. Landing copy rules

- **Context:** The taste-skill copy rules: the h1 names the category and the buyer; one hard fact on the first screen; the main action has the same words everywhere; no invented figures, logos or testimonials.
- **Decision:** h1 "GST bookkeeping for Indian freelancers and small shops"; hard fact "JPG, PNG, HEIC or PDF, up to 10 MB a bill" (from the F2 spec); main action "Continue with Google" in the nav, hero and close, all linking to `/sign-in`, whose button has the same words (one wording for new and returning users; the interface review caught that "Sign up" led to a "Sign in" page). Demo amounts are integer paise that add up exactly; demo GSTINs are masked so they can't match a real business.
- **Why:** Plain claims a CA or shop owner can check. Invented numbers would be the first thing an interviewer or user questions.
- **Trade-offs:** The landing describes the full v1 (checks, review, monthly export) while only F1 is built. That is acceptable before launch, but the page must not go live before F2-F7 ship.

### D30. Landing look after autosend.com (supersedes the layout part of D28; fonts superseded by D32)

- **Context:** After the first build the owner asked for inspiration from vibrant.design (a gallery of landing sections) and "clean UI like autosend.com". The taste-skill layout (every section exactly one screen, no hairlines inside sections) clashed with that reference, and the viewport audit showed fixed-height sections clipping content at 768-1024 and at 200% zoom.
- **Decision:** Public pages (landing, sign-in, 404) share `app/landing.css`, scoped to `.landing`: a warm paper ground, white panels framed by 1px hairlines, Fraunces (soft axis, light weight, italic emphasis words) as the display face, Geist Mono uppercase for eyebrows, row titles and actions, Geist for body. Sections are content height. Feature sections are a numbered panel (`#01 · Review`): a hairline-divided list of rows on the left, a product window on a dotted, tinted stage on the right. A row of four spec facts replaces a stats band. The app shell keeps the plain Tiesen look. The brand stays Tiesen blue (autosend uses violet).
- **Why:** The owner's reference wins over a skill's defaults. Content-height sections can't clip, and product windows inset on both sides (bleeding only off the bottom) keep every value visible at every width. Fraunces is a free, self-hosted stand-in for autosend's licensed Cooper.
- **Alternatives:** Keep the one-screen layout (it fights the reference and clips); copy autosend's pixel-art photos (not ours to use, and we have none of our own).
- **Trade-offs:** One more font file on public pages. The taste gate's layout checks no longer apply to this page. The stats row uses spec facts (10 MB, 4 checks, ₹1, 1 file), never usage numbers, until there are real ones.

### D31. Fixes from the three parallel reviews

- **Context:** Subagents ran the `interface-review`, `review-animations` and `viewport-audit` skills, report only, against the new pages.
- **Decision:** Fixed:
  - **Motion:**
    - The demo's placeholder bars now leave with their values.
    - The scan line is linear and clipped to the bill.
    - Pausing the demo stops every loop.
    - The status pill has a fixed width.
    - The rows keep a constant height when the bill changes.
    - The inner entrance animations skip the first frame.
    - The hero entrance is 400 ms with a 50 ms stagger.
    - Dropdowns open in 180 ms.
    - Reduced motion keeps short fades instead of hard cuts.
    - Button presses don't scale under reduced motion.
  - **Interface:**
    - The main action reads "Continue with Google", the same words as the sign-in button.
    - The Google button can't get stuck on "Opening Google…".
    - Sign-out shows progress, reports errors, and uses `replace`.
    - Long workspace names and emails are never truncated without a way to read them.
    - The error page no longer points to a support channel that doesn't exist.
    - The avatar has a solid focus outline.
    - `loading.tsx` now sits above the layout that checks the session (route group `(shell)`).
  - **Viewport:**
    - Tap targets are at least 44 px on phones.
    - Window titles truncate instead of wrapping.
    - Nothing clips at 1024.
- **Why:** Each finding was a real defect a user would hit; all were small, local fixes.
- **Trade-offs:** The closing call to action stays inside `<main>` rather than `<footer>` now that the taste-skill shell is gone, which also resolves the review's landmark note.

### D32. Fonts: Space Grotesk and DM Sans (supersedes the fonts in D10 and D30)

- **Context:** The owner asked for the fonts used on notyetlaunched.xyz. Measured in the browser: Space Grotesk 500 with about -0.045em tracking for headings, Space Grotesk 600 for buttons, DM Sans for body.
- **Decision:** App-wide, through the root layout and `packages/ui` globals: DM Sans is `--font-sans`, Space Grotesk is a new `--font-heading` (Tailwind `font-heading`) applied to `h1`-`h3` and the Button. Geist Mono stays for code and tabular figures. The public pages' small uppercase labels (`.caps`, formerly `.mono`) use Space Grotesk. Fraunces and Geist Sans are removed.
- **Why:** One family pair everywhere instead of a landing-only display face. Both are free Google fonts, self-hosted by `next/font`.
- **Trade-offs:** Space Grotesk has no italic, so emphasis words in headings are a synthesised oblique, as on the reference site. The app shell's look changes slightly too, which is intended for consistency.

### D33. Landing "#02" as a stageshow bento

- **Context:** The owner asked to use the stageshow skill to make the bento more pleasing. The previous #02 and #03 were two identical panels (rows on the left, a window on the right), plus a separate facts row. In stageshow's terms that is "flat" and repeats the same window signal.
- **Decision:** Replace them with one ruled bento in the "hero and strip" layout, following `references/bento.md`:
  - **Hero UI (2/3):** the GST checks. It is the only window chrome in the grid. It plays once on scroll-in, the checks resolving 320 ms apart, and the duplicate lands as the flag. Its poster frame is the finished state, so a grid already on screen at load never replays. The window runs off the tile's foot.
  - **Stat:** "₹1" at display size on the paper ground.
  - **One component:** the same-state / other-state switch with its CGST and SGST split.
  - **Object:** the month's `.xlsx` file as a tilted sheet.
  - **Collection:** the PDF, JPG, HEIC and PNG marks, bleeding off the right edge.

  The tiles share one frame: run-in copy at the top (a bold lead and a gray continuation, 18 px), the picture on the copy gutter below it. Neighbours alternate kind. No real string repeats across tiles: the hero uses the Kaveri IGST bill and the switch uses the Sharma CGST/SGST bill. On phones the hero tile recomposes (details wrap, shorter window title) instead of truncating its values.

- **Why:** The bento rules: not every tile is UI, one clear hero, one moving tile, short copy outside the picture, and every string said once.
- **Alternatives:** Vendor the stageshow kit's `Stage` (not vendored, D28); keep the two side-by-side panels (flat and repetitive).
- **Trade-offs:** The kit's film and gate scripts can't check a component built without its `Stage`, so this grid was checked by hand in the browser at 1440, 1024 and 390 (no overflow, no tap target under 44 px, no text under 10 px). The `checks-preview` and `report-preview` components were removed.

### D34. Bytes go browser -> storage directly; only heavy work is queued

- **Context:** The request was to keep every bill in Cloudflare R2 (never on the app server) and to run uploads and retrievals through a queue with retries and status tracking.
- **Decision:** The browser gets a 5-minute presigned PUT from `POST /api/uploads/sign` and uploads straight to R2. Content-Type and Content-Length are part of the signature, so the store itself refuses a different type or size (tested against SeaweedFS and from a real browser: 403). After the PUT, `POST /api/bills` creates the bill and queues the work _about_ the file. Opening one bill is a synchronous 5-minute signed GET (`GET /api/files/:id/url`), not a job. Only heavy retrieval, a month's originals as a zip, is a job (`build-download`).
- **Why:** File bytes in a queue payload or through a Vercel function would hit size limits (Redis memory, Vercel's 4.5 MB body cap) and cost bandwidth twice. Queueing a single-file read would turn a 50 ms redirect into a polling loop for no gain: the store already serves bytes reliably. The queue earns its place where work is slow or can fail: verification, extraction, zipping.
- **Alternatives:** Proxy uploads through a route handler (simple, but body limits and double bandwidth); queue every read (latency and complexity with nothing to retry).
- **Trade-offs:** The client must call two endpoints around the PUT. R2 needs a CORS rule for the app origin (README); SeaweedFS allows any origin by default, so local dev won't catch a missing rule.

### D35. A separate `process-upload` job verifies the bytes before extraction

- **Decision:** The worker HEADs the object, checks the size, sniffs the magic bytes (`sniffMime` in core: JPG, PNG, PDF, HEIC brands) against the declared type, and recomputes the sha256 against the one the browser sent. Only then does the file become `verified` and `extract-bill` get queued. Byte problems throw `PermanentJobError` (a BullMQ `UnrecoverableError`), so they fail at once, without retries. A missing object or a storage/DB error is retryable (3 attempts, exponential backoff). On final failure the bill becomes `failed` with a short fixed reason; the file is never deleted.
- **Why:** The signed headers stop a different size or type at upload, but not a renamed file (an `.exe` declared as `image/png` with the right length). Checking magic bytes is the PRD's security requirement, and the hash check means the stored bytes are the ones deduplicated on. Splitting this from extraction means the LLM never sees an unverified file, and each queue gets its own concurrency and retry behaviour.
- **Alternatives:** Verify inside `extract-bill` (one queue, but extraction retries would redo verification, and failures would mix byte problems with LLM problems); trust the client's type (fails the PRD's magic-byte check).
- **Trade-offs:** One extra hop (milliseconds) per bill. The worker downloads each file once to hash it; at 10 MB maximum this is fine, and extraction will need the bytes anyway.

### D36. Job status lives in Postgres; BullMQ job id = `jobs.id`; commit, then enqueue

- **Decision:** A `jobs` table (workspace, kind, subject, input, result, status, attempts, last_error, timings) mirrors each BullMQ job. The worker's `tracked()` wrapper sets `active` on start, back to `queued` with the error between retries, then `succeeded` or `failed`. `GET /api/jobs/:id` reads this table, scoped by workspace. The row's id is the BullMQ job id. A partial unique index on `(kind, subject_id)` gives one upload job per file and one extraction per bill. Route handlers commit the rows first and enqueue after; the hourly sweep re-enqueues any row still `queued` with 0 attempts after 10 minutes.
- **Why:** Redis evicts finished jobs (`removeOnComplete`) and isn't scoped by tenant; Postgres is durable, queryable ("all failed jobs this week") and filtered by `workspace_id` like everything else. Using the row id as the job id makes every enqueue idempotent: BullMQ ignores a duplicate id, so a retried request or a sweep re-enqueue can't double-process. Commit-then-enqueue plus the sweep is a light form of the outbox pattern: if Redis is down between the two steps, the work is delayed, not lost.
- **Alternatives:** Read status from BullMQ (`queue.getJob`): no history after eviction and no tenant scoping. A full transactional outbox table with a relay process: stronger ordering, but more moving parts than this needs. Enqueue first, then commit: a crash leaves a job pointing at rows that don't exist.
- **Trade-offs:** Two writes per state change. The row can lag BullMQ by one step if the worker dies mid-update; the next attempt corrects it.

### D37. Dedupe on sha256, resume pending uploads, rate-limit from the database

- **Decision:** `files.status` is `pending | verified | rejected`. Signing the same bytes again (same workspace and sha256) returns `duplicate` with the existing bill if there is one, or re-signs the same pending file if the earlier upload never finished. A new upload is refused with 429 (`RateLimitedError`, new in core) once a workspace has created 60 files in the last hour, counted in Postgres. The sweep deletes pending files older than 24 hours that never got a bill (object and row), re-checking "no bill" inside the delete. `files.original_name` keeps the user's file name for display and downloads; object keys are `ws/{workspaceId}/files/{fileId}`, with ids only.
- **Why:** The hash check runs before any byte is uploaded, so a duplicate costs neither bandwidth nor an LLM call (PRD cost goal). Resuming means a flaky phone connection doesn't leave orphan rows that block a retry through the unique hash. A DB count needs no extra service and is exact; at 60 an hour it's one indexed query. Keeping names out of keys keeps bill details out of storage logs.
- **Alternatives:** A Redis token bucket for rate limiting (faster, but one more failure mode; worth it if limits get tighter or broader); `abandoned` as a status instead of deleting (would keep blocking a re-upload of the same bytes).
- **Trade-offs:** The rate limit counts rows, so a pending upload that is later swept still counted for that hour. Rejected files are kept (never lose a file), so re-uploading the identical bad bytes returns the failed bill as a duplicate.

### D38. Month zips are streamed and expire after a day

- **Decision:** `build-download` selects the month's verified files, reads them one at a time, and writes a zip with fflate's streaming `Zip` (stored, not compressed) into a multipart upload (`@aws-sdk/lib-storage`) at `ws/{ws}/downloads/{jobId}.zip`, with backpressure. The job result holds the key and count; `GET /api/jobs/:id` turns the key into a 5-minute signed link. The sweep deletes zips a day after they finish.
- **Why:** 200 bills at up to 10 MB each won't fit comfortably in a worker's memory; streaming keeps it to about one file. JPG, HEIC and PDF are already compressed, so deflate would spend CPU for almost nothing. The zip is a convenience copy; the originals stay put.
- **Alternatives:** `zipSync` in memory (simplest, unsafe at the top end); a zip built per request in a route handler (Vercel time and memory limits).
- **Trade-offs:** Concurrency 1 for this queue, so two users' zips run one after the other. Fine at current scale; raise it when needed.

### D39. Shared `storage` and `queue` packages; isolated integration tests

- **Decision:**
  - `@billbuddy/storage` wraps the S3 client: path-style URLs, and checksums only when required, because SDK v3's default CRC32 checksums aren't supported by R2/SeaweedFS presigned uploads.
  - `@billbuddy/queue` holds queue names, Zod payload schemas, retry defaults and the producer, so web and worker agree at compile time and the worker re-parses at runtime.
  - Neither package reads env. The web app parses S3/Redis env lazily on first use (`server/infra.ts`), so a missing key breaks uploads with a clear message instead of the landing page.
  - `bullmq` is `serverExternalPackages`, and it and `@aws-sdk/client-s3` are direct deps of `apps/web`, because Bun's isolated installs left them unresolvable from the web app (a dev-server warning, caught in the browser check).
  - Tests use the real services, isolated per suite:
    - The worker has its own `billbuddy_worker_test` database, because turbo runs suites in parallel and each truncates.
    - Every run gets its own BullMQ key prefix, so a running dev worker never takes test jobs.
    - Each suite has its own bucket.
  - CI starts Redis and SeaweedFS with `docker compose up -d redis s3` (SeaweedFS needs its config file mounted, which service containers can't do before checkout).
- **Why:** The guarantees under test (signed-header enforcement, retries, backoff, idempotent enqueues, cascade rules) belong to the real systems; mocks would have passed while the real store or queue behaved differently.
- **Trade-offs:** `bun run test` needs Docker running. Retry tests use a 300 ms fixed backoff instead of production's exponential 2 s / 4 s.

### D40. Claude through the Anthropic SDK for extraction (supersedes the PRD's "Vercel AI SDK")

- **Context:** The PRD named the Vercel AI SDK with an unnamed "cheap" and "strong" vision model. Before building F3 we compared Claude and Gemini (Gemini has a free tier, but on it Google may use the submitted data to improve its products, which doesn't fit bills full of business details). The owner chose Claude.
- **Decision:** `packages/ai` calls Claude with the official `@anthropic-ai/sdk`. Cheap tier: `claude-haiku-5-5` (effort medium). Strong tier: `claude-opus-5-5` (effort medium) with server-side fallbacks, so an overloaded Opus is served by another model instead of failing; the model that actually answered is what gets logged. Output is a Zod schema through structured outputs (`messages.parse` + `zodOutputFormat`), then re-checked with `safeParse`. The worker gets the call as `Deps.extractBill`, so tests inject a fake.
- **Why:** One provider and its own SDK means features land on day one (structured outputs, fallbacks, per-model usage in `usage.iterations`) without waiting for an adapter. Structured outputs make the answer match the schema by construction; we still validate because the schema's min/max are checked client-side. Haiku is ~40x cheaper than Opus per token, so the cheap pass keeps the PRD's "< Rs 1 per bill" target even with some escalations.
- **Alternatives:** Vercel AI SDK (one more layer, and provider-agnostic code we don't need yet); Gemini free tier (no cost, but the data-use terms); one strong model for everything (simpler, ~40x the cost).
- **Trade-offs:** Switching providers later means rewriting `extract.ts` (about 150 lines; the schema, prompt and worker stay). Claude doesn't take HEIC, so the worker converts it (D43). The ask-your-books agent (F10) can still choose its own SDK when we get there.

### D41. GST rules as pure functions; the model copies, code checks

- **Context:** F4: GSTIN, totals, tax split and dates must be validated in code, not trusted from the model.
- **Decision:** `packages/core` (tests first, 202 tests):
  - `gstin.ts`: format, state code (01-38, 97, 99) and the mod-36 check character (verified on GSTN's published sample), in that order; `normalizeGstin` uppercases and strips spaces and dashes.
  - `extraction.ts`: the model's answer (`billExtractionSchema`) has amounts as printed strings; `normalizeExtraction` turns them into paise and basis points and records `UNREADABLE_*` issues instead of guessing.
  - `validation.ts`: items = subtotal and subtotal + taxes = total within Rs 1; CGST = SGST within 1 paisa; IGST never mixed with CGST/SGST; intra- vs inter-state checked against the workspace's state (only when the GSTIN is valid and the state is known); known GST rates only; date not in the future and at most 18 months old; tax without a GSTIN flagged. All tolerances live in `gst-config.ts`.
  - `shouldEscalate` (any issue except a duplicate, or a key field under 0.7 confidence) and `decideStatus` (`ready` only with no issues and confident key fields).
- **Why:** The prompt tells the model to copy what's printed and never correct the arithmetic, so a bill that doesn't add up is caught here instead of silently "fixed". Strings from the model are parsed exactly (D5), never through floats.
- **Alternatives:** Ask the model to also validate (it would rationalise wrong numbers); hard-fail on any issue (loses the reading the reviewer needs).
- **Trade-offs:** The 18-month rule and the rate list are judgement calls kept in one config file. A gst-tester subagent added 71 edge-case tests and found two gaps (an unreadable rate passing silently; tax that can't be checked with no items or subtotal), both fixed with new issue codes.

### D42. `extract-bill`: escalate once, log every call, re-use paid answers on retry

- **Decision:** For a `processing` bill with a verified file: check the spend cap, read the bytes, call the cheap model, normalize, validate, check duplicates (same seller GSTIN + invoice number elsewhere in the workspace). If the cheap answer is unusable or `shouldEscalate`, call the strong model once and keep its reading if it gave one. Save fields, items, issues and status in one transaction guarded by `status = processing`. Every call writes an `extraction_runs` row: tokens, cost, latency, the served model, and either the parsed answer (`raw_output = {tier, output}`) or a short error code. Retryable API errors (connection, 408/409/429, 5xx) throw so BullMQ retries; anything else is a `PermanentJobError` and the bill fails with a fixed message. When both models fail to give an answer, the bill goes to review as `EXTRACTION_FAILED` for manual entry.
- **Why the re-use:** a retry after the strong call times out would otherwise pay for the cheap call again. Before calling a tier, the processor looks for a successful run for this bill, tier and prompt version and uses it. With the status guard, a duplicate job is a no-op and a retry costs only the call that failed.
- **Why save a failing reading:** the review screen (F5) needs the values to correct; `validation_errors` says what to look at.
- **Alternatives:** Escalate in a separate job (more moving parts for one extra call); keep retrying the strong model on bad totals (costs more without new information).
- **Trade-offs:** `raw_output` holds the extracted bill (it's in our own DB, like the bill row itself; it never goes to logs). A misread GSTIN longer than 15 characters isn't stored in `vendor_gstin`; its issue is.
- **Tests:** 13 integration cases against real Postgres, Redis and S3 with a scripted fake model (`test/fake-extractor.ts`): clean bill, escalation, review on a mismatch, refusal, both refusing, duplicate, spend cap (before the first call and before escalation), India-day boundary, retry with re-use, permanent error, idempotent skip.

### D43. Daily spend cap per India day; images converted and resized in the worker

- **Spend cap:** before each call, sum today's `extraction_runs.cost_millipaise` for the workspace, where "today" starts at midnight `Asia/Kolkata`, and compare with `daily_llm_budget_paise * 1000`. Over the cap the bill goes to review as `SPEND_CAP_REACHED` (with the cheap reading if there was one) instead of calling the model. "Today" for date validation is also the India date. Why: users think in India days; a UTC day would reset at 05:30. A soft cap (checked before each call, so one call can overshoot) needs no locking.
- **Images:** HEIC is converted with `heic-convert` (pure JS, works on Railway without system libraries); every image goes through `sharp` (EXIF rotate, fit inside 1600 px, JPEG quality 88). PDFs go as-is as document blocks, which Claude reads as text plus page images. Why: Claude doesn't accept HEIC, and 1600 px is the PRD's cost rule; phone photos are 3-4x that.
- **Trade-offs:** The cap is per workspace, not global; a global ceiling belongs in the Anthropic Console's spend limit. An image that passes the magic-byte check but won't decode fails permanently with "Couldn't open this image".

### D44. LLM cost from token usage at a fixed exchange rate

- **Decision:** `models.ts` holds per-model USD prices per million tokens and `USD_TO_INR = 88`. `costMillipaise` prices input, output, cache writes (1.25x input) and cache reads (0.1x), and uses `usage.iterations` when a fallback served part of the call. An unknown model is priced as the strong tier.
- **Why:** The spend cap and the admin metrics (F12) need a number at the moment of the call; the invoice arrives a month later. Pricing an unknown model high errs toward stopping early.
- **Trade-offs:** The rupee figure drifts with the exchange rate and with price changes; both are constants to update in one file. It's an estimate for limits and dashboards, not accounting.

### D45. A person's edit goes through the same rules as the model's reading

- **Context:** F5: the review form must save corrections and re-check the bill. A bill can also fail a check because the printed bill itself is wrong (a shop's arithmetic slip), and it would then sit in review forever.
- **Decision:**
  - The form sends the same shape the model returns (amounts as typed strings). `normalizeEdit` reuses `normalizeExtraction`, so typed and extracted values are parsed by one function. Values that don't parse are field errors (400 with `fields`), never stored as null.
  - The server re-runs `validateBill` and the duplicate check, then `reviewedStatus`: `ready` when every check passes, else `needs_review`.
  - **Accept as printed:** the person can confirm the bill is right as printed. It becomes `ready`, the failing checks stay in `validation_errors` (so the CA export can flag them), and the override is a `corrections` row (`acceptedAsPrinted`, with the failing codes).
  - `diffBill` writes one `corrections` row per changed field (`total`, `items.2.amount`, a whole line when added or removed), with the user's id. Old and new values are stored as paise.
  - After a save, confidence is set to 1 for every field: a person checked them. The model's original confidence stays in `extraction_runs.raw_output`.
- **Why:** One parser and one rulebook means the review screen can't let through what extraction would flag, and validation is never loosened to clear a bill (CLAUDE.md). The override keeps a human in charge without hiding the problem. Per-field corrections are what the eval set and prompt fixes (Week 2-3) need: which fields the model gets wrong.
- **Alternatives:** Skip re-validation for human edits (a typo would go straight to the CA); block saving until all checks pass (stuck bills); store one snapshot per save instead of per-field rows (harder to count "how often is `total` wrong").
- **Trade-offs:** Items are compared by position, so deleting line 1 records every later line as changed. Fine for an audit trail; a smarter diff can come if the numbers need it.

### D46. Edit safety: optimistic locking, still-processing guard, shared duplicate query

- **Decision:**
  - `PATCH` sends the `updatedAt` the form loaded. The server locks the row (`FOR UPDATE`) and returns 409 if it changed, so two tabs (or a phone and a laptop) can't silently overwrite each other.
  - A bill still `processing` is refused (409): the worker's save is guarded on `processing`, and a person's edit would be overwritten or race it.
  - A `failed` bill can be edited, so a bill the model couldn't read can be typed in by hand.
  - The duplicate lookup moved to `packages/db` (`findDuplicateInvoice`) and `indiaToday` to core; the worker and the web app now share both.
  - `ValidationError` carries optional `fields`; `handleRoute` returns them, and the form shows each message under its input.
- **Why:** Optimistic locking needs no lock held while someone types; a stale save is rare and the fix (reload) is obvious. Sharing the query keeps "what counts as a duplicate" in one place.
- **Alternatives:** Last write wins (silent data loss); a version integer column (needs a migration; `updatedAt` already exists and is set on every write).
- **Trade-offs:** `updatedAt` is compared at millisecond precision, which is what JS dates carry; every writer of a bill sets it through Drizzle, so the stored value always round-trips.

### D47. Review page and list: URL filters, keyset paging, layout choices

- **Decision:**
  - **Filters live in the URL** (`/app?status=needs_review&q=kaveri`), so a view can be shared, bookmarked and reloaded. Month means the invoice month, or the upload month in India time for bills not read yet. Vendor search is `ILIKE` with `%` and `_` escaped, served by the existing trigram index.
  - **Keyset paging** on `(created_at, id)`. The cursor carries `created_at` as Postgres text, because a JS `Date` drops microseconds and could skip or repeat a row. Tested with 55 bills.
  - **The board adopts new server props during render** instead of remounting (`key`). Remounting on every search keystroke lost the input's focus, found in the browser check. Polling replaces only the first page; "Show more" rows are kept separately and reset when filters change. A poll that was in flight during a filter change is ignored.
  - **Native `<select>`** for status, category and the form's category: the phone's own picker, no extra dependency. This replaced the planned shadcn Select.
  - **Item fields use a container query**, so they lay out by the form column's width: narrow beside the bill on desktop, wide on a tablet. The first version used viewport breakpoints and cut values off at 1024 px.
  - **The bill preview** shows JPG and PNG as an image and PDF in an iframe, from a 5-minute inline link. HEIC gets an "Open the original" link, because only Safari can display it.
- **Why:** Each choice came from a real constraint: a shareable filtered view, exact paging, focus while typing, and values that stay readable at every width. Checked at 1024 px and 375 px: no horizontal scroll, no tap target under 44 px, no clipped values.
- **Trade-offs:** HEIC bills can't be compared side by side outside Safari yet; a JPEG preview made by the worker (it already converts HEIC for the model) would fix that. Month filtering on an expression can't use the `(workspace_id, invoice_date)` index fully; fine at hundreds of bills a month.

### D48. Database connections for Neon: pooler-safe, idle-closing

- **Context:** Neon Free gives 100 compute-hours a month and suspends the database after 5 idle minutes, but only when no connection is open. Vercel functions open their own pools, many at once. The worker is one long-lived process.
- **Decision:**
  - `connectionOptions()` in `packages/db/src/client.ts` (unit-tested): `prepare: false` when the URL is a transaction pooler (Neon's `-pooler` host or `pgbouncer=true`), `idle_timeout: 20` always.
  - The web app uses the **pooled** URL with a pool of 3 on Vercel (10 elsewhere). The worker uses the **direct** URL.
  - Migrations run from the worker image (`src/migrate.ts`) on the direct URL as Railway's pre-deploy command, before the new worker starts.
- **Why:** A transaction pooler hands each transaction to any server connection, so a statement prepared on one isn't there on the next (random "prepared statement does not exist" errors). Without an idle timeout the worker would hold connections forever and Neon would never suspend, burning the 100 hours in about four days. Migrating before start means new code never runs against an old schema, and a failed migration stops the deploy while the old worker keeps running.
- **Alternatives:** Neon's serverless HTTP driver on Vercel (a second driver and query path to test); migrating at worker start (a crash loop if it fails, and two replicas would race); migrating from the Vercel build (a preview build would migrate the production database).
- **Trade-offs:** The first query after a suspend waits for Neon to wake (a few hundred ms). With the worker's queue polling, the database can still wake often; watch compute-hours in the first week.

### D49. Free-tier hosting: Vercel, Neon, Railway (worker + Redis), R2 (supersedes the PRD's Upstash)

- **Context:** The owner wants to launch on free plans. Pricing fetched 2026-12-17. Cloudflare Workers (with OpenNext) was considered instead of Vercel.
- **Decision:** Vercel Hobby for web in `sin1`, Neon Free in Singapore, Railway Free for the worker plus Railway's Redis in the same project, Cloudflare R2 for files.
- **Why Vercel over Workers:** Next.js runs on Vercel with no code changes. The Workers free plan allows 10 ms of CPU per request; server rendering plus Better Auth plus Zod would hit it, and OpenNext needs a per-request DB client instead of our shared pool. Revisit when the app charges users (Workers Paid is cheap at scale) or if Vercel Hobby's non-commercial terms start to matter.
- **Why Railway Redis over Upstash:** BullMQ polls Redis constantly even when idle; on Upstash's free 500K commands a month that is likely to run out (an estimate, not measured). Railway Redis is a container billed by resources from the same $5 credit, with no command count, and the worker reaches it on the private network.
- **Why Singapore:** Neon has no India region. Each page makes several queries, so the functions sit next to the database rather than next to the user.
- **Trade-offs:** Vercel reaches Redis over Railway's public TCP proxy (small egress cost, a password-protected port on the internet). Railway Free is 0.5 GB RAM per service, tight for `sharp` on large photos. Hobby is for non-commercial use; moving to Pro ($20/month) is needed before charging.

### D50. Worker image: Node with Bun as the installer; CI builds it

- **Decision:** `apps/worker/Dockerfile` starts from `node:22-bookworm-slim`, copies the Bun binary from `oven/bun:1.4.3`, installs only the worker's workspace graph (`bun install --frozen-lockfile --filter @billbuddy/worker`, dev dependencies included because the worker runs TypeScript through tsx, D2), and starts with `node --import tsx src/index.ts`. The build context is the repo root (`.dockerignore` keeps `.env`, `.git`, docs and evals out). A CI job builds the image and checks that it gets as far as env validation.
- **Why:** Same runtime as local and tests (D9). Running `node` directly, not through a package script, lets Railway's SIGTERM reach the worker so running jobs finish (D7). Building in CI catches a broken Dockerfile or lockfile on the PR, not at deploy.
- **Alternatives:** Railway's Railpack auto-build (less control over Bun + Node in a workspace); bundling the worker to plain JS (D2's deferred option: smaller image, one more build step).
- **Trade-offs:** The image carries dev dependencies. Docker Desktop wasn't installed on the dev machine when this was written, so the first build ran in CI.
