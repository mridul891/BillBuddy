import { formatPaise } from "@billbuddy/core";
import { Button } from "@billbuddy/ui/components/button";
import Link from "next/link";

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
      <div className="flex gap-3">
        <Button asChild>
          <Link href="/sign-up">Get started</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </div>
    </main>
  );
}
