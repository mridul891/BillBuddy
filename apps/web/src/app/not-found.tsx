import { Button } from "@billbuddy/ui/components/button";
import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";

export default function NotFound() {
  return (
    <div className="landing flex min-h-screen flex-col">
      <header className="wrap flex h-14 items-center">
        <Wordmark className="inline-flex min-h-11 items-center" />
      </header>
      <main className="grid flex-1 place-items-center px-5 pb-24">
        <div className="t-enter t-enter-sm grid max-w-sm justify-items-center gap-4 text-center">
          <p className="caps text-xs text-primary">Error 404</p>
          <h1 className="display text-4xl">
            This page <em>doesn&apos;t</em> exist
          </h1>
          <p className="text-pretty text-muted-foreground">
            The link may be old or mistyped. Your bills are safe.
          </p>
          <Button asChild className="caps text-xs max-sm:h-11">
            <Link href="/">Go to the home page</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
