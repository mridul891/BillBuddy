# BillBuddy

AI bookkeeping copilot for Indian freelancers and small shops: forward a bill, get GST-checked data, reconcile with your bank, export for your CA.

PRD and architecture: [docs/PRD.md](docs/PRD.md)
Build log and architecture decisions (what was done and why): [docs/DECISIONS.md](docs/DECISIONS.md)

## Prerequisites

- Node 22+ and Bun 1.4+ (`curl -fsSL https://bun.sh/install | bash`)
- Docker
- Python 3.11+ (evals only)
- `jq` (used by the Claude Code hooks): `brew install jq` / `sudo apt install jq` / `winget install jqlang.jq`
- Claude Code: `npm install -g @anthropic-ai/claude-code`

## Setup

```bash
git init && git add . && git commit -m "chore(repo): initial project setup"
cp .env.example .env        # fill in keys
docker compose up -d
echo "s3.bucket.create -name bills" | docker compose exec -T s3 weed shell   # once
bun install
npx skills install          # restores the design skills pinned in skills-lock.json (gitignored, D28)
bun --filter @billbuddy/db db:migrate
bun run dev                 # http://localhost:3000
```

### Google sign-in

Sign-in is Google only (D26). To sign in locally, create an OAuth client in Google Cloud Console
(APIs & Services -> Credentials -> OAuth client ID -> Web application) with the redirect URI
`http://localhost:3000/api/auth/callback/google`, then set `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` in `.env`. Without them, `/sign-in` shows a setup note instead of the button.

### Bill storage and background jobs

Bills go straight from the browser to object storage with a 5-minute signed URL; the bytes never
pass through the web app, Redis or a job payload. `bun run dev` also starts the worker, which
verifies each upload (size, magic bytes, sha256), queues extraction, builds month zips on request
and runs an hourly sweep. Job status lives in the `jobs` table (D34-D38).

Locally this is SeaweedFS on `:9000` (the `bills` bucket above; tests create their own buckets).
For Cloudflare R2:

1. Create a private bucket (R2 -> Create bucket), e.g. `billbuddy-bills`. No public access.
2. Create an API token (R2 -> Manage API tokens) with **Object Read & Write** on that bucket only.
3. Set in `.env` (or Vercel and Railway): `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`,
   `S3_REGION=auto`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
4. Add a CORS rule on the bucket so browsers can upload (SeaweedFS allows any origin by default; R2 doesn't):

   ```json
   [
     {
       "AllowedOrigins": ["http://localhost:3000", "https://<your-app-domain>"],
       "AllowedMethods": ["PUT", "GET"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

5. Optional: a lifecycle rule deleting `ws/*/downloads/` after 2 days, as a backstop to the sweep.

### Bill extraction (Claude)

The worker reads each bill with Claude Haiku 5.5 and re-reads it once with Claude Opus 5.5 when
Haiku is unsure or the GST checks fail (D40-D42). Give the worker credentials one of two ways:

```bash
ant auth login   # browser sign-in to a Claude Console account, picked up by the SDK
```

or set `ANTHROPIC_API_KEY` in `.env` (and on Railway). Each workspace has a daily AI budget
(`workspaces.daily_llm_budget_paise`, default Rs 50); past it, new bills wait in review. Tests use
a scripted fake model, so `bun run test` never calls the API or costs money.

## Deploy

Free tiers only (D48-D50): **Vercel Hobby** (web), **Neon Free** (Postgres), **Railway** (worker +
Redis), **Cloudflare R2** (bills). Neon has no India region, so the database is in Singapore and
the Vercel functions run next to it (`apps/web/vercel.json`, `sin1`).

| Variable                                                                                 | Vercel (web)                 | Railway (worker)                          |
| ---------------------------------------------------------------------------------------- | ---------------------------- | ----------------------------------------- |
| `DATABASE_URL`                                                                           | Neon **pooled** URL          | Neon **direct** URL                       |
| `REDIS_URL`                                                                              | Railway Redis **public** URL | `${{Redis.REDIS_URL}}?family=0` (private) |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION=auto` | R2 (same values)             | R2 (same values)                          |
| `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), `BETTER_AUTH_URL` (`https://<domain>`) | yes                          | -                                         |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                               | yes                          | -                                         |
| `ANTHROPIC_API_KEY`                                                                      | -                            | yes                                       |

Set secrets in each dashboard, never in the repo. Order:

1. **Neon.** Create a project in `aws-ap-southeast-1` (Singapore). From Connect, copy both URLs:
   pooled (host has `-pooler`) and direct. The client turns prepared statements off on the pooled
   URL and closes idle connections after 20 s so the free compute can suspend (D48).
2. **R2.** Bucket, token and CORS as in [Bill storage](#bill-storage-and-background-jobs), with
   your Vercel domain in `AllowedOrigins`.
3. **Railway.** New project -> Deploy from GitHub repo. Then add a database -> Redis.
   - Worker service settings: Root Directory stays `/` (the worker imports workspace packages);
     Config file path `/apps/worker/railway.json`. It builds `apps/worker/Dockerfile`, runs
     migrations as the pre-deploy step (a failed migration stops the deploy and the old worker
     keeps running), then starts the worker.
   - Redis service -> Settings -> Networking: enable the public TCP proxy and copy
     `REDIS_PUBLIC_URL` for Vercel. `?family=0` lets ioredis use Railway's IPv6 private network.
4. **Vercel.** Import the repo, Root Directory `apps/web`, framework Next.js (it installs with Bun
   from `bun.lock`). Add the variables for **Production and Preview** before the first build:
   `env.ts` validates them during `next build`.
5. **Google.** Add `https://<domain>/api/auth/callback/google` as a redirect URI. While the consent
   screen is in Testing, only listed test users can sign in. Preview deployments can't sign in
   (their URLs aren't registered redirect URIs).
6. **Anthropic.** Set a monthly spend limit in the Console; the per-workspace cap (D43) is not a
   global ceiling.

Check: `GET /api/health` on the domain, sign in, upload one bill (one real Claude call), watch it
reach Ready or Review. The worker log on Railway shows job ids only.

## Claude Code in this repo

| What           | Where                         | Use                                                                                                  |
| -------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| Project memory | `CLAUDE.md` + one per package | Loaded automatically; holds rules like "money is paise"                                              |
| Settings       | `.claude/settings.json`       | Allowed/blocked commands, hooks                                                                      |
| Hooks          | `.claude/hooks/`              | Block edits to `.env`, lockfile, old migrations, locked prompts; auto-format after edits             |
| Skills         | `.claude/skills/`             | `/feature F3`, `/db-change`, `/eval`, `/commit`, `/progress`; design skills via `npx skills install` |
| Subagents      | `.claude/agents/`             | `code-reviewer`, `gst-tester`, `security-reviewer`                                                   |
| MCP            | `.mcp.json`                   | Context7 for up-to-date library docs (approve on first run)                                          |

Personal overrides go in `.claude/settings.local.json` (gitignored).

## First session

Open the folder in a terminal, run `claude`, and paste:

> Read CLAUDE.md and docs/PRD.md. Scaffold the monorepo for Week 1 item 1: create `apps/web` (Next.js 15, Tailwind, shadcn/ui), `apps/worker` (Node + TypeScript + BullMQ, tsx for dev), and `packages/core`, `packages/db`, `packages/ai`, `packages/ui` with package.json, tsconfig extending `tsconfig.base.json`, ESLint and Vitest. Wire `bun run dev`, `lint`, `typecheck`, `test` through turbo. Show me the plan first.

Then work feature by feature: `/feature F1`, `/feature F2`, ... Ask the `code-reviewer` agent to review before each `/commit`, and start each day with `/progress`.
