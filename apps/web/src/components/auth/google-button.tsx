"use client";

import { Button } from "@billbuddy/ui/components/button";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function GoogleButton({ next }: { next: string }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      className="w-full"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        // Full-page redirect to Google; Better Auth handles the callback and creates the user.
        await authClient.signIn.social({ provider: "google", callbackURL: next });
        setPending(false);
      }}
    >
      Continue with Google
    </Button>
  );
}
