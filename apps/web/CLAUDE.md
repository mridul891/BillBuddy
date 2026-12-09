# apps/web (Next.js 15, App Router)

- Package name: `@billbuddy/web`. Deploys to Vercel.
- Never call the LLM for extraction here. Create the job and return; the worker does it.
- Route Handlers live in `src/app/api/**/route.ts`. Validate every body/query with a Zod schema from `@billbuddy/core`.
- Get the session with Better Auth on the server, then `workspaceId` from it. Never read workspace id from the client.
- Server components fetch data; client components (`"use client"`) only for interactivity.
- UI: shadcn/ui from `@billbuddy/ui`, Tailwind. Format money with `formatPaise()` from core, never by dividing inline.
- Upload flow: request `/api/uploads/sign` -> PUT to R2 -> `POST /api/bills`. Files never go through a route handler body.
- The ask-your-books agent runs here (`src/server/agent/`), streaming via the AI SDK.
