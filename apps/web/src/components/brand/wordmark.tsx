import { cn } from "@billbuddy/ui/lib/utils";
import Link from "next/link";

/** Text-only wordmark. No invented logo glyph until there's a real one. */
export function Wordmark({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "rounded-sm text-[15px] font-semibold tracking-tight text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-4 focus-visible:outline-ring",
        className,
      )}
    >
      BillBuddy
    </Link>
  );
}
