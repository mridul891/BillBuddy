import { cn } from "@billbuddy/ui/lib/utils";
import { ChecksTile } from "./checks-tile";

/*
 * Feature bento, built to the stageshow bento rules (D33). Ruled family: one panel, 1px rules,
 * no gaps, copy at the top of every tile, the picture below it on the copy gutter.
 *   GST checks  hero UI (2/3), the only window chrome   | ₹1  stat
 *   Tax split   one component | CA report  object       | File types  collection
 * Neighbours alternate kind; no real string repeats across tiles; one tile moves.
 */

function Tile({
  lead,
  rest,
  className,
  children,
  id,
}: {
  lead: string;
  rest: string;
  className?: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <article
      id={id}
      className={cn("relative flex scroll-mt-20 flex-col overflow-hidden bg-card", className)}
    >
      {/* Run-in copy: a bold lead and a gray continuation at the same size. */}
      <p className="px-7 pt-7 text-lg leading-snug text-pretty sm:px-8 sm:pt-8">
        <span className="font-heading font-semibold tracking-[-0.02em]">{lead}</span>{" "}
        <span className="text-muted-foreground">{rest}</span>
      </p>
      <div className="mt-7 flex-1 px-7 sm:px-8">{children}</div>
    </article>
  );
}

export function Bento() {
  return (
    <div className="hair grid gap-px bg-(--hair) md:grid-cols-2 lg:grid-cols-3">
      <Tile
        lead="Four checks on every bill."
        rest="The AI reads it. Code decides whether to trust it."
        className="md:col-span-2"
      >
        <ChecksTile />
      </Tile>

      <StatTile />

      <Tile lead="The right tax split." rest="CGST and SGST in your state, IGST across states.">
        <TaxSplit />
      </Tile>

      <Tile
        id="report"
        lead="One file for your CA."
        rest="Every bill, input tax credit by rate, and what's flagged."
      >
        <ReportFile />
      </Tile>

      <Tile lead="Any bill you have." rest="Photos or PDFs, up to 10 MB each.">
        <FileTypes />
      </Tile>
    </div>
  );
}

/* Stat: one real number at display size, close under its lead; the label under it. */
function StatTile() {
  return (
    <article className="flex flex-col justify-center gap-3 bg-(--paper) px-7 py-10 sm:px-8">
      <p className="text-lg text-muted-foreground">Totals checked to within</p>
      <p className="font-heading text-7xl font-medium tracking-[-0.05em] whitespace-nowrap tabular-nums">
        ₹1
      </p>
      <p className="max-w-[16rem] text-lg leading-snug text-pretty">
        Taxable value plus tax must match the bill, or it goes to review.
      </p>
    </article>
  );
}

/* One component at real size: the state switch, "Same state" chosen, the split it gives. */
function TaxSplit() {
  return (
    <div aria-hidden="true" data-ui className="grid max-w-[300px] gap-4 pb-8">
      <div className="grid grid-cols-2 rounded-lg bg-secondary p-1 text-sm">
        <span className="rounded-md bg-card py-2 text-center font-medium shadow-sm">
          Same state
        </span>
        <span className="py-2 text-center text-muted-foreground">Other state</span>
      </div>
      <dl className="grid gap-2.5 rounded-lg border bg-card p-4 text-sm tabular-nums">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">CGST 9%</dt>
          <dd>₹810.00</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">SGST 9%</dt>
          <dd>₹810.00</dd>
        </div>
        <div className="flex justify-between border-t pt-2.5 text-muted-foreground">
          <dt>IGST</dt>
          <dd>—</dd>
        </div>
      </dl>
    </div>
  );
}

/* Object: the month's Excel file as a sheet of paper, cropped by the tile's foot. */
function ReportFile() {
  return (
    <div aria-hidden="true" data-ui className="relative h-[200px]">
      <div className="absolute top-3 left-3 h-[230px] w-[230px] rotate-[4deg] rounded-lg border bg-secondary" />
      <div className="absolute top-0 left-0 h-[240px] w-[240px] -rotate-[2deg] rounded-lg border bg-card p-4 shadow-md">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-md bg-emerald-600 font-heading text-[11px] font-bold text-white">
            XLSX
          </span>
          <span className="min-w-0 truncate text-xs font-medium">billbuddy-december-2026</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5 text-[11px]">
          {["Bills", "ITC by rate", "Categories", "Flagged"].map((t, i) => (
            <span
              key={t}
              className={cn(
                "rounded px-1.5 py-0.5",
                i === 1
                  ? "bg-emerald-600/10 text-emerald-800"
                  : "bg-secondary text-muted-foreground",
              )}
            >
              {t}
            </span>
          ))}
        </div>
        <div className="mt-4 grid gap-2">
          {[86, 70, 78, 60].map((w, i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <span className="h-1.5 rounded-full bg-border" style={{ width: `${w - 30}%` }} />
              <span className="h-1.5 w-10 rounded-full bg-border" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* Collection: the four file types as document marks, bleeding off the tile's right edge. */
function FileTypes() {
  const types = [
    { ext: "PDF", tone: "bg-rose-600" },
    { ext: "JPG", tone: "bg-sky-600" },
    { ext: "HEIC", tone: "bg-amber-600" },
    { ext: "PNG", tone: "bg-teal-600" },
  ];
  return (
    <div aria-hidden="true" data-ui className="relative -mr-8 h-[200px]">
      <div className="absolute top-2 left-0 flex gap-4">
        {types.map((t, i) => (
          <div
            key={t.ext}
            className="relative h-[136px] w-[108px] shrink-0 rounded-lg border bg-card shadow-sm"
            style={{ transform: `translateY(${i % 2 ? 14 : 0}px)` }}
          >
            {/* folded corner */}
            <span className="absolute top-0 right-0 size-5 rounded-bl-md border-b border-l bg-secondary" />
            <div className="grid gap-1.5 p-3 pt-8">
              <span className="h-1.5 w-14 rounded-full bg-border" />
              <span className="h-1.5 w-10 rounded-full bg-border" />
            </div>
            <span
              className={cn(
                "absolute bottom-3 left-3 rounded px-1.5 py-0.5 font-heading text-[11px] font-bold text-white",
                t.tone,
              )}
            >
              {t.ext}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
