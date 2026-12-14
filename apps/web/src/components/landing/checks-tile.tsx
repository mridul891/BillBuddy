"use client";

import { cn } from "@billbuddy/ui/lib/utils";
import { AlertTriangle, Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/*
 * Bento hero tile (stageshow "Hero UI"): the one window in the grid. It plays once as the grid
 * scrolls in: the four checks resolve top to bottom, 320 ms apart, and the duplicate check
 * lands as the flag. Poster = the finished state, which server render, reduced motion and a
 * grid already on screen at load all show.
 */
type Phase = "poster" | "armed" | "played";

// Kaveri Print House, an out-of-state bill: 4,250 + 765 (IGST 18%) = 5,015.
const RESULTS: { name: string; detail: string; ok: boolean }[] = [
  { name: "GSTIN", detail: "29AAKC••••M1ZQ, Karnataka", ok: true },
  { name: "Tax split", detail: "IGST only, vendor out of state", ok: true },
  { name: "Totals", detail: "₹4,250.00 + ₹765.00 = ₹5,015.00", ok: true },
  { name: "Duplicates", detail: "KPH-7716 already filed on 6 Dec", ok: false },
];

export function ChecksTile() {
  const ref = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("poster");

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let first = true;
    const io = new IntersectionObserver(
      ([e]) => {
        const inView = Boolean(e?.isIntersecting);
        if (first) {
          first = false;
          // Already on screen at load: keep the poster, never replay what was just seen.
          if (inView) return io.disconnect();
          setPhase("armed");
          return;
        }
        if (inView) {
          setPhase("played");
          io.disconnect();
        }
      },
      { threshold: 0.45 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const done = phase !== "armed";

  return (
    <div ref={ref} aria-hidden="true" data-ui className="relative h-[352px]">
      {/* Enters from the bottom: inset on the copy gutter, the tile's foot crops only its padding. */}
      <div className="absolute inset-x-0 top-0 min-h-[420px] max-w-[560px] rounded-t-xl border border-b-0 bg-card shadow-lg">
        <div className="flex h-10 items-center gap-2 border-b px-4">
          <span className="size-2.5 shrink-0 rounded-full bg-border" />
          <span className="size-2.5 shrink-0 rounded-full bg-border" />
          <span className="size-2.5 shrink-0 rounded-full bg-border" />
          <span className="ml-3 min-w-0 truncate text-xs text-muted-foreground">
            Checks<span className="max-sm:hidden"> · Kaveri Print House</span>
          </span>
          <span
            className={cn(
              "ml-auto shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium transition-[background-color,color] duration-300 ease-(--ease-out)",
              done ? "bg-amber-500/15 text-amber-800" : "bg-secondary text-muted-foreground",
            )}
            style={{ transitionDelay: done && phase === "played" ? "1280ms" : "0ms" }}
          >
            {/* Both labels share one cell, so the pill never changes width. */}
            <span className="grid [&>*]:[grid-area:1/1]">
              <span className={cn("transition-opacity duration-200", done && "opacity-0")}>
                Checking
              </span>
              <span className={cn("transition-opacity duration-200", !done && "opacity-0")}>
                Needs review
              </span>
            </span>
          </span>
        </div>
        <ul className="grid gap-1 p-3 text-sm">
          {RESULTS.map((r, i) => {
            const delay = phase === "played" ? `${i * 320}ms` : "0ms";
            return (
              <li
                key={r.name}
                className={cn(
                  "flex items-start gap-3 rounded-lg p-3 ring-1 transition-[background-color,box-shadow] duration-300 ease-(--ease-out)",
                  !r.ok && done ? "bg-amber-500/10 ring-amber-500/40" : "ring-transparent",
                )}
                style={{ transitionDelay: delay }}
              >
                <span
                  className={cn(
                    "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-white transition-[background-color,transform] duration-300 ease-(--ease-out)",
                    !done ? "scale-90 bg-border" : r.ok ? "bg-emerald-600" : "bg-amber-500",
                  )}
                  style={{ transitionDelay: delay }}
                >
                  {r.ok ? (
                    <Check className="size-3" strokeWidth={3} />
                  ) : (
                    <AlertTriangle className="size-3" strokeWidth={3} />
                  )}
                </span>
                <span className="grid min-w-0 gap-0.5">
                  <span className="font-medium">{r.name}</span>
                  <span className="text-muted-foreground tabular-nums">{r.detail}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
