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
