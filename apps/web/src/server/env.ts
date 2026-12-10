import "server-only";
import path from "node:path";
import { z } from "zod";

// The shared .env lives at the repo root, but Next.js only reads .env files from apps/web.
// Load the root file here, before parsing. Node's loader never overrides variables that are
// already set, so real environment values (Vercel, CI) always win. No file: nothing happens.
try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  // no root .env (production, CI): use the real environment
}

// Empty strings in .env (e.g. `GOOGLE_CLIENT_ID=`) mean "not set".
const optional = z
  .string()
  .optional()
  .transform((v) => v || undefined);

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z.url(),
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
  })
  // Google is the only way in, so production can't start without it. In development the
  // sign-in page shows setup steps instead, so the rest of the app is still usable.
  .refine(
    (e) => e.NODE_ENV !== "production" || Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET),
    { message: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required in production" },
  );

// Fails fast at startup with a readable list of what's missing, instead of a vague error mid-request.
export const env = envSchema.parse(process.env);

/** True once both Google OAuth keys are set. */
export const googleConfigured = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
