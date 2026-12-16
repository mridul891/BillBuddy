# apps/web (Next.js 15, App Router)

- Package name: `@billbuddy/web`. Deploys to Vercel.
- Never call the LLM for extraction here. Create the job and return; the worker does it.
- Route Handlers live in `src/app/api/**/route.ts`. Validate every body/query with a Zod schema from `@billbuddy/core`.
- Get the workspace with `requireWorkspace()` (pages) or `requireApiWorkspace()` (route handlers) from `src/server/session.ts`. Never read workspace id from the client.
- Wrap route handlers in `handleRoute()` (`src/server/http.ts`) so typed errors map to HTTP codes.
- Env vars are read only through `src/server/env.ts` (Zod-validated; loads the root .env).
- Server components fetch data; client components (`"use client"`) only for interactivity.
- UI: shadcn/ui from `@billbuddy/ui`, Tailwind. Format money with `formatPaise()` from core, never by dividing inline.
- Bill reads/edits live in `src/server/bills.ts` (`getBill`, `updateBill`, `listBills`). Edits parse with core `normalizeEdit` and re-validate with `validateBill`; never write bill fields from a route without that.
- Upload flow: request `/api/uploads/sign` -> PUT to R2 -> `POST /api/bills`. Files never go through a route handler body.
- The ask-your-books agent runs here (`src/server/agent/`), streaming via the AI SDK.
