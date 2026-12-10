import "server-only";
import { signUpSchema } from "@billbuddy/core";
import { account, session, user, verification } from "@billbuddy/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { db } from "./db";
import { env, googleEnabled } from "./env";
import { ensureWorkspace } from "./workspace";

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // No email provider yet, so no verification/reset emails. See docs/DECISIONS.md.
    requireEmailVerification: false,
  },
  socialProviders:
    googleEnabled && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {},
  hooks: {
    // The form validates for instant feedback; this is the check that counts.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email") return;
      const parsed = signUpSchema.safeParse(ctx.body);
      if (!parsed.success) {
        throw new APIError("BAD_REQUEST", {
          message: parsed.error.issues[0]?.message ?? "Invalid sign-up",
        });
      }
    }),
  },
  databaseHooks: {
    user: {
      create: {
        // Every new user (email or Google) gets their own workspace as owner.
        after: async (created) => {
          await ensureWorkspace(db, created);
        },
      },
    },
  },
  // Must be last: lets server actions set auth cookies.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
