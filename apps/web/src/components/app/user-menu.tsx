"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@billbuddy/ui/components/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@billbuddy/ui/components/dropdown-menu";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")
  ).toUpperCase();
}

export function UserMenu({
  name,
  email,
  image,
  workspaceName,
}: {
  name: string;
  email: string;
  image: string | null;
  workspaceName: string;
}) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Account menu for ${name}`}
        className="grid size-11 place-items-center rounded-full outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        <Avatar className="size-8">
          {image ? <AvatarImage src={image} alt="" referrerPolicy="no-referrer" /> : null}
          <AvatarFallback className="text-xs font-medium">{initials(name)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64">
        <DropdownMenuLabel className="grid gap-0.5 font-normal">
          <span className="text-sm font-medium break-words">{name}</span>
          <span className="text-xs break-all text-muted-foreground">{email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="grid gap-0.5 font-normal">
          <span className="text-xs text-muted-foreground">Workspace</span>
          <span className="text-sm break-words">{workspaceName}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signingOut}
          onSelect={async (e) => {
            // Keep the menu open so "Signing out…" and any error stay visible.
            e.preventDefault();
            setSigningOut(true);
            setFailed(false);
            const { error } = await authClient.signOut();
            if (error) {
              setSigningOut(false);
              setFailed(true);
              return;
            }
            // replace: Back should not return to /app after signing out.
            router.replace("/sign-in");
            router.refresh();
          }}
        >
          <LogOut aria-hidden="true" />
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
        {failed ? (
          <p role="alert" className="px-2 py-1.5 text-xs text-destructive">
            Couldn&apos;t sign out. Check your connection and try again.
          </p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
