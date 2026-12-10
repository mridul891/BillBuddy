"use client";

import { Button } from "@billbuddy/ui/components/button";
import Link from "next/link";

// Catches render errors below the root layout. Shows the digest (a server-side log id),
// never the error message, which could contain bill data.
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="grid min-h-screen place-items-center px-5 pb-24">
      <div className="grid max-w-sm justify-items-center gap-4 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Something went wrong on our side</h1>
        <p className="text-pretty text-muted-foreground">
          Nothing you uploaded was lost. Try again in a moment.
        </p>
        {error.digest ? (
          <p className="text-sm text-muted-foreground">
            Error code{" "}
            <code className="rounded bg-secondary px-2 py-1 font-mono text-xs">{error.digest}</code>
          </p>
        ) : null}
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={reset} className="max-sm:h-11">
            Try again
          </Button>
          <Button asChild variant="outline" className="max-sm:h-11">
            <Link href="/">Go to the home page</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
