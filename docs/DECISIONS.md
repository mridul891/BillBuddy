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

| Date       | Step                                                                                               | Decisions  |
| ---------- | -------------------------------------------------------------------------------------------------- | ---------- |
| 2026-12-09 | Added Claude Code config (settings, hooks, skills, agents), CI workflow and MCP config             | -          |
| 2026-12-09 | Scaffolded monorepo: `apps/web`, `apps/worker`, `packages/{core,db,ai,ui}` wired through Turborepo | D1, D2, D4 |
| 2026-12-09 | Raised Node from 20 to 22                                                                          | D3         |
| 2026-12-09 | `packages/core`: paise money utils + typed errors, tests written first (24 tests)                  | D5, D6     |
| 2026-12-09 | `apps/worker`: BullMQ worker with stub `extract-bill` processor                                    | D7         |
| 2026-12-09 | `packages/ui`: shadcn/ui set up in the shared package; trimmed home page JS from 80.9 kB to 127 B  | D8         |
| 2026-12-09 | Switched package manager from pnpm to Bun                                                          | D9         |
| 2026-12-09 | Applied the "Tiesen" tweakcn theme; Geist fonts via `next/font`                                    | D10        |
| 2026-12-09 | `git init`, first commit, pushed to GitHub                                                         | -          |
| 2026-12-10 | CI green on GitHub (lint, typecheck, test)                                                         | -          |
| 2026-12-10 | Local infra up: Postgres + pgvector, Redis, S3 storage. Replaced MinIO with SeaweedFS              | D11, D12   |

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
- **Gotcha found:** The shadcn CLI wrote `import { cn } from "cn"` and installed a separate `cn` package. Fixed to import the project's own `@billbuddy/ui/lib/utils` so there is one `cn()`.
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
