"use client";

import { cn } from "@billbuddy/ui/lib/utils";
import { Check, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DEMO_BILLS, money, type DemoBill } from "./bills";

/*
 * Hero demo, built to the stageshow method: one window bled off the corner, a few real strings,
 * values that change in place, a finished poster frame for reduced motion and screenshots, and a
 * loop that pauses offscreen. Story ("what the system does"), about 8 s per bill:
 *   1 reading  ->  2 fields fill top to bottom  ->  3 checks tick  ->  4 Ready (holds 2.5 s)
 * The next bill arrives as new data instead of rewinding the old one in view.
 */

type Step = 1 | 2 | 3 | 4;
const BEATS: { step: Step; ms: number }[] = [
  { step: 1, ms: 1100 },
  { step: 2, ms: 1700 },
  { step: 3, ms: 1500 },
  { step: 4, ms: 2700 },
];

const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
// Server snapshot is false; with step starting at 4 the server HTML is the poster frame either way.
function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

export function BillDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  // Poster first (finished bill), so server render, screenshots and reduced motion all show the payoff.
  const [billIndex, setBillIndex] = useState(0);
  const [step, setStep] = useState<Step>(4);
  // The first frame arrives with the hero's own entrance; inner entrances start once the loop runs.
  const [cycled, setCycled] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(Boolean(e?.isIntersecting)), {
      threshold: 0.35,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const playing = visible && !paused && !reduced;

  useEffect(() => {
    if (!playing) return;
    const i = BEATS.findIndex((b) => b.step === step);
    const beat = BEATS[i] ?? BEATS[3]!;
    const t = window.setTimeout(() => {
      setCycled(true);
      if (step === 4) {
        setBillIndex((n) => (n + 1) % DEMO_BILLS.length);
        setStep(1);
      } else {
        setStep((BEATS[i + 1]?.step ?? 4) as Step);
      }
    }, beat.ms);
    return () => window.clearTimeout(t);
  }, [playing, step]);

  const bill = DEMO_BILLS[billIndex]!;
  const shown = reduced ? 4 : step;

  return (
    <div ref={ref} className="relative" data-ui data-paused={!playing}>
      <div
        className="stage-ground relative h-[420px] overflow-hidden sm:h-[500px]"
        aria-hidden="true"
      >
        {/* Centred window, inset on both sides; it bleeds only off the bottom, so values never clip. */}
        <div className="absolute inset-x-4 top-6 mx-auto max-w-[640px] rounded-xl border bg-card shadow-lg sm:inset-x-8 sm:top-12">
          <div className="flex h-10 items-center gap-2 border-b px-4">
            <span className="size-2.5 rounded-full bg-border" />
            <span className="size-2.5 rounded-full bg-border" />
            <span className="size-2.5 rounded-full bg-border" />
            <span className="ml-3 min-w-0 truncate text-xs text-muted-foreground">
              Bills · December
            </span>
          </div>
          <BillWindow key={billIndex} bill={bill} step={shown} animate={cycled} />
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent" />
      </div>
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        className="absolute right-3 bottom-3 z-10 grid size-11 sm:size-9 place-items-center rounded-full border bg-background/90 text-muted-foreground shadow-sm transition-[color,transform] duration-150 ease-(--ease-out) hover:text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97] motion-reduce:hidden"
        aria-label={paused ? "Play the bill demo" : "Pause the bill demo"}
      >
        {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
      </button>
    </div>
  );
}

function BillWindow({ bill, step, animate }: { bill: DemoBill; step: Step; animate: boolean }) {
  const rows: { label: string; value: string; strong?: boolean }[] = [
    { label: "Vendor", value: bill.vendor },
    { label: "GSTIN", value: bill.gstin },
    { label: "Invoice", value: bill.invoice },
    { label: "Taxable value", value: money(bill.taxable) },
    ...bill.taxes.map((t) => ({ label: t.label, value: money(t.amount) })),
    { label: "Total", value: money(bill.total), strong: true },
  ];

  return (
    <div className="grid gap-6 p-5 md:grid-cols-[180px_minmax(0,1fr)]">
      {/* The bill itself: a paper slip. Filler bars, its total the one real string. */}
      <div
        className={cn(
          "relative hidden h-[300px] overflow-hidden rounded-md border bg-background p-4 shadow-xs md:block",
          animate && "t-bill-in",
        )}
      >
        <div className="grid gap-2">
          <div className="h-2 w-20 rounded-full bg-foreground/70" />
          <div className="h-1.5 w-28 rounded-full bg-border" />
          <div className="h-1.5 w-16 rounded-full bg-border" />
        </div>
        <div className="mt-6 grid gap-2.5">
          {[72, 56, 80, 48].map((w, i) => (
            <div key={i} className="flex justify-between">
              <div className="h-1.5 rounded-full bg-border" style={{ width: `${w}%` }} />
              <div className="h-1.5 w-6 rounded-full bg-border" />
            </div>
          ))}
        </div>
        <div className="absolute inset-x-4 bottom-4 flex items-baseline justify-between border-t pt-3">
          <span className="text-[10px] text-muted-foreground">Total</span>
          <span className="text-xs font-semibold tabular-nums">{money(bill.total)}</span>
        </div>
        {/* Scan line while reading. */}
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-transparent to-primary/15 opacity-0",
            step === 1 && "t-scan opacity-100",
          )}
        />
      </div>

      <div className="grid content-start gap-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Extracted fields</span>
          <Status step={step} animate={animate} />
        </div>
        <dl className="grid min-h-[13.5rem] content-start gap-2.5 text-sm">
          {rows.map((r, i) => (
            <div key={r.label} className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">{r.label}</dt>
              <dd className="relative min-w-0 text-right">
                <span
                  className={cn(
                    "inline-block tabular-nums transition-[opacity,transform] duration-300 ease-(--ease-out)",
                    r.strong && "font-semibold",
                    step >= 2 ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
                  )}
                  style={{ transitionDelay: step >= 2 ? `${i * 110}ms` : "0ms" }}
                >
                  {r.value}
                </span>
                <span
                  className={cn(
                    "absolute top-1/2 right-0 h-2 -translate-y-1/2 rounded-full bg-border transition-opacity duration-200 ease-(--ease-out)",
                    step >= 2 ? "opacity-0" : "opacity-100",
                  )}
                  style={{
                    width: `${[60, 72, 54, 46, 40, 40, 50][i] ?? 48}%`,
                    transitionDelay: step >= 2 ? `${i * 110}ms` : "0ms",
                  }}
                />
              </dd>
            </div>
          ))}
        </dl>
        <ul className="grid gap-1.5 border-t pt-3 text-xs">
          {bill.checks.map((c, i) => {
            const on = step >= 3;
            return (
              <li key={c} className="flex items-center gap-2">
                <span
                  className={cn(
                    "grid size-4 place-items-center rounded-full transition-[background-color,color] duration-200",
                    on ? "bg-emerald-600 text-white" : "bg-border text-transparent",
                  )}
                  style={{ transitionDelay: on ? `${i * 320}ms` : "0ms" }}
                >
                  <Check className="size-3" strokeWidth={3} />
                </span>
                <span className={cn(on ? "text-foreground" : "text-muted-foreground")}>{c}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Status({ step, animate }: { step: Step; animate: boolean }) {
  const ready = step === 4;
  const label = step === 1 ? "Reading" : step === 2 ? "Reading" : step === 3 ? "Checking" : "Ready";
  return (
    <span
      className={cn(
        "inline-flex h-6 min-w-[5.75rem] items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-[background-color,color] duration-300",
        ready ? "bg-emerald-600/10 text-emerald-700" : "bg-secondary text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          ready ? "bg-emerald-600" : "t-pulse bg-muted-foreground",
        )}
      />
      {/* key: the word rises into place when it changes, instead of snapping. */}
      <span key={label} className={animate ? "t-swap" : undefined}>
        {label}
      </span>
    </span>
  );
}
