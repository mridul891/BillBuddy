import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GoogleButton } from "@/components/auth/google-button";
import { safeNextPath } from "@/lib/safe-next";
import { googleConfigured } from "@/server/env";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "Sign in · BillBuddy" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNextPath((await searchParams).next);
  if (await getSession()) redirect(next);

  return (
    <div className="t-enter t-enter-sm panel grid w-full max-w-md gap-8 px-6 py-10 sm:px-10">
      <div className="grid gap-2 text-center">
        <h1 className="display text-4xl text-balance">
          Sign in to <em>BillBuddy</em>
        </h1>
        <p className="text-sm text-pretty text-muted-foreground">
          New here? Signing in with Google creates your account and a workspace for your bills.
        </p>
      </div>

      {googleConfigured ? (
        <GoogleButton next={next} />
      ) : (
        <div role="status" className="grid gap-2 rounded-lg border bg-card p-4 text-sm">
          <p className="font-medium">Google sign-in isn&apos;t set up yet</p>
          <p className="text-muted-foreground">
            Add <code className="font-mono text-xs">GOOGLE_CLIENT_ID</code> and{" "}
            <code className="font-mono text-xs">GOOGLE_CLIENT_SECRET</code> to the root{" "}
            <code className="font-mono text-xs">.env</code>, then restart the dev server. Steps are
            in <code className="font-mono text-xs">.env.example</code>.
          </p>
        </div>
      )}

      <p className="text-center text-xs text-pretty text-muted-foreground">
        BillBuddy only reads your name, email and profile photo from Google.
      </p>
    </div>
  );
}
