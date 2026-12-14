import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source (no build step), so Next compiles them.
  transpilePackages: [
    "@billbuddy/core",
    "@billbuddy/ui",
    "@billbuddy/db",
    "@billbuddy/ai",
    "@billbuddy/queue",
    "@billbuddy/storage",
  ],
  // BullMQ loads Lua scripts from disk at runtime, so it must stay external (as the AWS SDK is by
  // default). Both are also direct deps of apps/web: Bun installs per workspace, and Node has to
  // resolve external packages from here.
  serverExternalPackages: ["bullmq"],
  // Barrel packages: import only the pieces used instead of the whole library.
  experimental: { optimizePackageImports: ["radix-ui", "lucide-react"] },
};

export default nextConfig;
