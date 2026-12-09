import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source (no build step), so Next compiles them.
  transpilePackages: ["@billbuddy/core", "@billbuddy/ui", "@billbuddy/db", "@billbuddy/ai"],
  // Barrel packages: import only the pieces used instead of the whole library.
  experimental: { optimizePackageImports: ["radix-ui", "lucide-react"] },
};

export default nextConfig;
