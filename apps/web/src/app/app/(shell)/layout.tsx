import Link from "next/link";
import { UserMenu } from "@/components/app/user-menu";
import { Wordmark } from "@/components/brand/wordmark";
import { requireWorkspace } from "@/server/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireWorkspace();

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Wordmark href="/app" className="inline-flex min-h-11 items-center" />
          <span aria-hidden="true" className="h-5 w-px bg-border" />
          <span
            className="min-w-0 truncate text-sm text-muted-foreground"
            title={ctx.workspaceName}
          >
            {ctx.workspaceName}
          </span>
          <nav aria-label="Main" className="ml-2 hidden sm:block">
            <Link
              href="/app"
              aria-current="page"
              className="rounded-md px-2.5 py-1.5 text-sm font-medium text-foreground"
            >
              Bills
            </Link>
          </nav>
          <div className="ml-auto">
            <UserMenu
              name={ctx.userName}
              email={ctx.userEmail}
              image={ctx.userImage}
              workspaceName={ctx.workspaceName}
            />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
