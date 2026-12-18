# Worker image for Railway. Build from the repo root (the worker imports workspace packages):
#   docker build -f apps/worker/Dockerfile -t billbuddy-worker .
# Node runs the code (D9); Bun is only the installer, copied in from its official image.
FROM oven/bun:1.4.3 AS bun

FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun

ENV NODE_ENV=production

# Workspace manifests first, so the install layer is cached until a dependency changes.
COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/ai/package.json packages/ai/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/queue/package.json packages/queue/
COPY packages/storage/package.json packages/storage/
COPY packages/ui/package.json packages/ui/
# Only the worker and the packages it uses. Dev dependencies are included on purpose:
# the worker runs TypeScript source through tsx (D2), and the Anthropic SDK is a dev dep there.
RUN bun install --frozen-lockfile --filter @billbuddy/worker

COPY . .

WORKDIR /app/apps/worker
# Run node directly (not `bun run start`) so SIGTERM from Railway reaches the worker and it
# can finish running jobs before exiting (D7).
CMD ["node", "--import", "tsx", "src/index.ts"]
