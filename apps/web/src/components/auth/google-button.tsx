"use client";

import { Button } from "@billbuddy/ui/components/button";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { GoogleLogo } from "@/components/brand/google-logo";

export function GoogleButton({ next }: { next: string }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  // Back from Google can restore this page from the back/forward cache with pending still set.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setPending(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  return (
    <div className="grid gap-3">
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="caps w-full gap-3 text-xs max-sm:h-11"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setFailed(false);
          // Redirects the whole page to Google; on return Better Auth creates the session
          // (and the user and their workspace, on a first sign-in).
          try {
            const { error } = await authClient.signIn.social({
              provider: "google",
              callbackURL: next,
            });
            if (error) throw error;
          } catch {
            setPending(false);
            setFailed(true);
          }
        }}
      >
        <GoogleLogo className="size-[18px]" />
        {pending ? "Opening Google…" : "Continue with Google"}
      </Button>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          Couldn&apos;t reach Google. Check your connection and try again.
        </p>
      ) : null}
    </div>
  );
}
