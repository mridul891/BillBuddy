import { Button } from "@billbuddy/ui/components/button";
import { FileText } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Bills · BillBuddy" };

// Bills home. Until upload (F2) ships, this is the empty state, written to point forward.
export default function BillsPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Bills</h1>
          <p className="text-sm text-muted-foreground">
            Every bill you add, read and checked against GST rules.
          </p>
        </div>
        <Button disabled aria-describedby="upload-status" className="max-sm:h-11">
          Upload a bill
        </Button>
      </div>

      <section
        aria-labelledby="empty-title"
        className="mt-8 grid place-items-center rounded-xl border border-dashed px-6 py-20 text-center"
      >
        <div className="grid max-w-sm justify-items-center gap-3">
          <span className="grid size-11 place-items-center rounded-full bg-secondary text-muted-foreground">
            <FileText aria-hidden="true" className="size-5" />
          </span>
          <h2 id="empty-title" className="text-base font-medium">
            No bills yet
          </h2>
          <p className="text-sm text-pretty text-muted-foreground">
            Add a photo or PDF of a bill. BillBuddy reads the vendor, GSTIN and tax split, checks
            the totals, and files it for your CA.
          </p>
          <p id="upload-status" className="text-xs text-muted-foreground">
            Uploading is being built and opens in the next release.
          </p>
        </div>
      </section>
    </main>
  );
}
