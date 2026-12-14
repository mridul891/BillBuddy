import { cn } from "@billbuddy/ui/lib/utils";

// A product window on a tinted stage. The window is inset on both sides and bleeds only off
// the bottom, so its values never clip at any width (viewport audit).
export function StageWindow({
  title,
  className,
  stageClassName,
  children,
}: {
  title: string;
  className?: string;
  stageClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      data-ui
      className={cn("stage-ground relative h-[440px] overflow-hidden", stageClassName)}
    >
      <div
        className={cn(
          "absolute inset-x-4 top-6 rounded-xl border bg-card shadow-lg sm:inset-x-8 sm:top-10",
          className,
        )}
      >
        <div className="flex h-10 items-center gap-2 border-b px-4">
          <span className="size-2.5 shrink-0 rounded-full bg-border" />
          <span className="size-2.5 shrink-0 rounded-full bg-border" />
          <span className="size-2.5 shrink-0 rounded-full bg-border" />
          <span className="ml-3 min-w-0 truncate text-xs text-muted-foreground">{title}</span>
        </div>
        {children}
      </div>
    </div>
  );
}
