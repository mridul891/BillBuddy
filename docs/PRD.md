# BillBuddy: PRD & Architecture

Living version (with diagram): https://claude.ai/artifact/NNv6d3b1w7KL5xQpKgvnuJ
This file is the repo copy Claude Code reads. Keep the checklist at the bottom up to date.
What was actually built, and why each choice was made: [DECISIONS.md](DECISIONS.md).

## Overview

BillBuddy turns bill photos and PDFs into clean, GST-checked bookkeeping data, so a freelancer or small shop owner hands their CA one monthly report instead of a bag of receipts. 3-week build: Dec 9 to Dec 29, 2026.

**Problem.** Freelancers and small shops in India collect bills as WhatsApp photos and PDFs. At GST and ITR time they, or their CA, type them in by hand, miss input tax credit, and lose bills.

**Users.** Primary: freelancers and small shop owners with 20-200 bills a month and no accountant on staff. Secondary: small CA practices collecting bills from many clients.

**Goals (v1):** structured, validated data in under 30 s per bill; flag uncertain bills instead of guessing; match bills to bank transactions; monthly export a CA can use without retyping.

**Non-goals (v1):** filing GST returns or calling the GST portal; payroll, invoicing, inventory, multi-currency; native mobile apps.

| Metric                                        | Target by Dec 29 |
| --------------------------------------------- | ---------------- |
| Field-level extraction accuracy (labeled set) | >= 90%           |
| Bills needing manual review                   | < 20%            |
| Bank transactions auto-matched                | >= 70%           |
| Median processing time per bill               | < 15 s           |
| LLM cost per bill                             | < Rs 1           |
| Real users with >= 1 month of bills           | >= 5             |

## Stack

TypeScript everywhere; Python only for `evals/run_eval.py`.

| Layer         | Choice                                                              |
| ------------- | ------------------------------------------------------------------- |
| Monorepo      | Bun workspaces + Turborepo                                          |
| Web + API     | Next.js 15 App Router (Route Handlers + Server Actions)             |
| UI            | Tailwind, shadcn/ui, TanStack Table, Recharts                       |
| Auth          | Better Auth                                                         |
| DB            | PostgreSQL (Neon) + Drizzle, pgvector, pg_trgm                      |
| Queue/cache   | Redis (Railway, D49) + BullMQ                                       |
| Worker        | Node service `apps/worker`                                          |
| Files         | Cloudflare R2, signed URLs (SeaweedFS locally)                      |
| LLM           | Anthropic SDK: Claude Haiku 5.5 first, Opus 5.5 on escalation (D40) |
| Bot           | Telegram Bot API                                                    |
| Export        | exceljs + @react-pdf/renderer                                       |
| Observability | Langfuse + Sentry + pino                                            |
| Tests         | Vitest, Playwright (one happy path)                                 |
| Deploy        | Vercel (web), Railway (worker), GitHub Actions CI (D49)             |

## Features

| ID  | Pri | Feature                 | Acceptance criteria                                                                                      |
| --- | --- | ----------------------- | -------------------------------------------------------------------------------------------------------- |
| F1  | P0  | Auth + workspace        | Google sign-in only (D26); every query scoped to workspace                                               |
| F2  | P0  | Bill upload             | JPG/PNG/HEIC/PDF <= 10 MB; direct upload to R2; "Processing" within 1 s                                  |
| F3  | P0  | AI extraction           | Matches Zod schema; per-field confidence; < 30 s p95                                                     |
| F4  | P0  | Validation              | GSTIN format+checksum; items + tax = total (+-Rs 1); duplicates; failures -> review                      |
| F5  | P0  | Review queue            | Image beside editable form; low-confidence fields highlighted; edits saved as corrections                |
| F6  | P0  | Bills list + categories | Auto category, editable; filter by month/category/status; vendor search                                  |
| F7  | P0  | Monthly CA export       | Excel: bills, GST input credit by rate, expenses by category, flagged; PDF cover                         |
| F8  | P1  | Bank reconciliation     | HDFC/SBI/ICICI parsers + column mapper; amount, date +-5 days, fuzzy vendor; matched/unmatched/suggested |
| F9  | P1  | Telegram bot            | Link via one-time code; replies with vendor + total                                                      |
| F10 | P1  | Ask your books          | Text-to-SQL on read-only views; shows SQL + rows                                                         |
| F11 | P1  | Dashboard               | 4 stat tiles, spend by category, month trend                                                             |
| F12 | P1  | Admin metrics           | Per-bill cost + latency; p50/p95; daily spend                                                            |
| F13 | P2  | CA multi-client view    | Invite by email; read-only role                                                                          |
| F14 | P2  | Email forwarding        | Inbound webhook creates bills from attachments                                                           |

Non-functional: private R2 + signed URLs, no bill data in logs, delete-my-data; jobs retry 3x with backoff, never lose the file; daily LLM spend cap per workspace, skip duplicate hashes; upload + review work on mobile.

## Architecture

```
Telegram bot --webhook--> Next.js (Vercel) <--HTTPS-- Browser --signed upload--> R2
                              |  enqueue                                        ^
                              v                                                 | reads file
                        Redis + BullMQ --jobs--> Worker (Railway) --vision call--> LLM APIs
                              |                       |
                              +-----> PostgreSQL <----+ save results
```

Flow:

1. Browser gets a signed URL from `/api/uploads/sign`, uploads straight to R2.
2. `POST /api/bills` creates the bill (`processing`) and enqueues `extract-bill`.
3. Worker downloads, resizes, calls the vision model, logs `extraction_runs`.
4. Worker validates; escalates once to the stronger model; marks `needs_review` or `ready`.
5. UI shows status (polling/SSE); user fixes flagged fields -> `corrections`.
6. Telegram: webhook stores the photo in R2, then step 2.
7. Bank CSV: `parse-statement` -> `reconcile`. Exports build on demand.

## Data model (money = integer paise)

| Table                      | Key columns                                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| users, sessions, accounts  | Better Auth                                                                                                                                                                    |
| workspaces                 | id, name, gstin, state_code, daily_llm_budget_paise                                                                                                                            |
| workspace_members          | workspace_id, user_id, role (owner / ca_viewer)                                                                                                                                |
| files                      | id, workspace_id, r2_key, sha256 (unique per workspace), mime, bytes, source                                                                                                   |
| bills                      | id, workspace_id, file_id, status, vendor_name, vendor_gstin, invoice_no, invoice_date, subtotal, cgst, sgst, igst, total, category, confidence jsonb, validation_errors jsonb |
| bill_items                 | id, bill_id, description, hsn, qty, rate, gst_rate, amount                                                                                                                     |
| extraction_runs            | id, bill_id, model, prompt_version, input_tokens, output_tokens, cost_millipaise, latency_ms, raw_output jsonb, error                                                          |
| corrections                | id, bill_id, field, old_value, new_value, user_id                                                                                                                              |
| bank_statements, bank_txns | txn: date, description, amount, direction, matched_bill_id, match_score, match_status                                                                                          |
| telegram_links             | user_id, chat_id, link_code, linked_at                                                                                                                                         |

Indexes: bills(workspace_id, invoice_date), bills(workspace_id, status), bank_txns(workspace_id, date, amount), trigram on bills.vendor_name.
Agent views `v_bills`, `v_bill_items` filtered by `current_setting('app.workspace_id')`; agent DB role can only SELECT them.

## AI layer

- **Extraction:** one structured-output call per bill with a Zod schema (Anthropic SDK `messages.parse`, D40); per-field confidence; prompts versioned (`packages/ai/prompts/extract.v1.ts`); escalate once if key-field confidence < 0.7 or validation fails; PDFs with a text layer send text + image.
- **Validation (code only):** GSTIN length/state/check digit; items = subtotal and subtotal + taxes = total (+-Rs 1); CGST = SGST intra-state, IGST alone inter-state; date not future and < 18 months old; duplicate vendor GSTIN + invoice no.
- **Ask your books:** tools `get_schema`, `run_sql`; SELECT only via SQL parser, LIMIT 200, 5 s timeout, restricted role, workspace id set server-side; answer shows SQL + rows; 20 test questions in `evals/agent_questions.json`.
- **Evals:** ~150 labeled real bills; `run_eval.py` reports field accuracy (normalized exact match), line-item F1, review rate, cost per bill, p50/p95 latency, by model and prompt version.

## API

| Method    | Route                         | Purpose                                       |
| --------- | ----------------------------- | --------------------------------------------- |
| POST      | /api/uploads/sign             | signed R2 URL + files row                     |
| POST      | /api/bills                    | create bill, enqueue extract-bill             |
| GET       | /api/bills                    | list + filters + pagination                   |
| GET/PATCH | /api/bills/:id                | detail; PATCH saves corrections, re-validates |
| POST      | /api/bank-statements          | upload CSV, enqueue parse + reconcile         |
| POST      | /api/reconcile/:txnId/confirm | accept/reject match                           |
| GET       | /api/exports/monthly          | Excel + PDF                                   |
| POST      | /api/ask                      | stream agent answer                           |
| POST      | /api/telegram/webhook         | bot updates (secret header)                   |
| GET       | /api/admin/metrics            | accuracy, cost, latency                       |

Security: workspace_id from session only; private bucket, 5-min signed URLs; rate limits 60 uploads/h, 30 questions/h per workspace; magic-byte file checks; secrets in env only.
Cost: skip duplicate hashes; resize to 1600 px; cheap model first; daily spend cap.

## Checklist

### Week 1 (Dec 9-15): upload to validated bill, deployed

- [x] Monorepo scaffold (web, worker, core, db, ai, ui; turbo lint/typecheck/test)
- [x] Docker Compose up + CI green on GitHub
- [x] Drizzle schema + migrations
- [x] Better Auth with workspaces (F1): Google only (needs OAuth keys to test by hand)
- [x] Landing, sign-in, app shell, 404 and error pages
- [x] Signed upload to R2, files + bills rows, extract-bill job (extraction itself is the next item)
- [x] Extraction with Zod schema; extraction_runs logging (also escalation, duplicate check and spend cap, D41-D43)
- [x] GST validation in packages/core with unit tests
- [x] Bills list + review screen (F5, F6: D45-D47)
- [ ] Deployed: Vercel + Railway (worker, Redis), Neon, R2 (config and docs ready: D48-D50)
- [ ] Start collecting real bills for labeling

### Week 2 (Dec 16-22): AI and backend depth

- [x] Escalation, duplicate detection, spend cap (built with extraction in Week 1)
- [ ] Label 150 bills; first run_eval.py results
- [ ] Bank CSV parsers + reconciliation job
- [ ] Ask-your-books agent with guardrails; 20 test questions
- [ ] Telegram bot with account linking
- [ ] Monthly Excel + PDF export

### Week 3 (Dec 23-29): polish, users, launch

- [ ] Dashboard + admin metrics
- [ ] Prompt improvements from eval failures; before/after numbers
- [ ] Onboard 5-15 real users
- [ ] Collect quotes / time-saved numbers
- [ ] README with diagram, eval table, demo GIF
- [ ] Demo video + launch post
- [ ] Update resume with real numbers
