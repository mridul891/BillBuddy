import { Skeleton } from "@billbuddy/ui/components/skeleton";

// Sits above (shell)/layout.tsx, so it shows while that layout checks the session and loads
// the workspace. Same geometry as the shell header and the bills page, so nothing jumps.
export default function Loading() {
  return (
    <div className="min-h-dvh" aria-busy="true" aria-label="Loading bills">
      <div className="border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="ml-auto size-8 rounded-full" />
        </div>
      </div>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-1">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-5 w-72 max-w-full" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
        <Skeleton className="mt-8 h-[330px] w-full rounded-xl" />
      </main>
    </div>
  );
}
