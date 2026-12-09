import { formatPaise } from "@billbuddy/core";
import { Button } from "@billbuddy/ui/components/button";

// Placeholder home page. Proves the workspace wiring: core (money utils) and ui (shadcn) both resolve.
export default function HomePage() {
  const sampleTotalPaise = 123450;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-6 py-24">
      <h1 className="text-3xl font-semibold tracking-tight">BillBuddy</h1>
      <p className="text-muted-foreground">
        Forward a bill, get GST-checked data, reconcile with your bank, export for your CA.
      </p>
      <div className="rounded-lg border p-4">
        <p className="text-sm text-muted-foreground">Sample bill total</p>
        <p className="text-2xl font-medium tabular-nums">{formatPaise(sampleTotalPaise)}</p>
      </div>
      <div>
        <Button disabled>Upload a bill (coming soon)</Button>
      </div>
    </main>
  );
}
