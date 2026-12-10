import type { LucideIcon } from "lucide-react";

export type FeatureRow = { icon: LucideIcon; title: string; body: string };

// Left column of a feature panel: caps title with an icon, one line of plain copy,
// rows divided by the panel's hairline.
export function FeatureRows({ rows }: { rows: FeatureRow[] }) {
  return (
    <ul className="hair divide-y divide-(--hair)">
      {rows.map((r) => (
        <li key={r.title} className="grid gap-2 px-6 py-6 sm:px-8">
          <h3 className="caps flex items-center gap-2.5 text-[13px]">
            <r.icon className="size-4 shrink-0" aria-hidden="true" />
            {r.title}
          </h3>
          <p className="text-[15px] text-pretty text-muted-foreground">{r.body}</p>
        </li>
      ))}
    </ul>
  );
}
