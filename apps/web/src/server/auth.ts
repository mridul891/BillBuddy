import "server-only";
import { account, session, user, verification } from "@billbuddy/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { testUtils } from "better-auth/plugins";
import { db } from "./db";
import { env } from "./env";
import { ensureWorkspace } from "./workspace";

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification },
  }),
  // Google is the only sign-in method: no passwords to store, reset or leak, and Google
  // has already verified the email. See docs/DECISIONS.md (D26).
  emailAndPassword: { enabled: false },
  socialProviders:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            // Always show the account chooser, so switching Google accounts is possible.
            prompt: "select_account",
          },
        }
      : {},
  databaseHooks: {
    user: {
      create: {
        // The first Google sign-in creates the user; give them their own workspace as owner.
        after: async (created) => {
          await ensureWorkspace(db, created);
        },
      },
    },
  },
  plugins: [
    // Test-only helpers (create users, log in without Google). Never loaded outside Vitest:
    // Next.js only ever sets NODE_ENV to development or production.
    ...(env.NODE_ENV === "test" ? [testUtils()] : []),
    // Must be last: lets server actions set auth cookies.
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
