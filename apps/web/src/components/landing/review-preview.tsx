import { AlertTriangle, Check } from "lucide-react";
import { StageWindow } from "./window";

// Picture for "How a bill gets filed": the review screen with one flagged field. The GSTIN was
// read with an O where the bill has a Q, so its check digit fails (compare checks-preview).
const FIELDS: { label: string; value: string; flag?: string }[] = [
  { label: "Vendor", value: "Kaveri Print House" },
  {
    label: "GSTIN",
    value: "29AAKC••••M1ZO",
    flag: "Check digit doesn't match. Compare it with the bill.",
  },
  { label: "Invoice", value: "KPH-7716" },
  { label: "Taxable value", value: "₹4,250.00" },
  { label: "IGST 18%", value: "₹765.00" },
  { label: "Total", value: "₹5,015.00" },
];

export function ReviewPreview() {
  return (
    <StageWindow title="Review · 1 field to check">
      <dl className="grid gap-3 p-5 text-sm">
        {FIELDS.map((f) => (
          <div key={f.label} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="shrink-0 text-muted-foreground">{f.label}</dt>
              <dd
                className={
                  f.flag
                    ? "min-w-0 truncate rounded-md bg-amber-500/15 px-2 py-0.5 font-medium text-amber-800 tabular-nums ring-1 ring-amber-500/40"
                    : "min-w-0 truncate tabular-nums"
                }
              >
                {f.value}
              </dd>
            </div>
            {f.flag ? (
              <p className="flex items-center gap-1.5 text-xs text-amber-800">
                <AlertTriangle className="size-3.5 shrink-0" />
                {f.flag}
              </p>
            ) : null}
          </div>
        ))}
      </dl>
      <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Check className="size-3.5 text-emerald-600" strokeWidth={3} />
          Totals add up
        </span>
        <span className="shrink-0 rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground">
          Save bill
        </span>
      </div>
    </StageWindow>
  );
}
