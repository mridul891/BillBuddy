import { billListQuerySchema } from "@billbuddy/core";
import type { Metadata } from "next";
import { BillsBoard, type BillFilters, type BillPage } from "@/components/bills/bills-board";
import { db } from "@/server/db";
import { listBills } from "@/server/bills";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Bills · BillBuddy" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

// Bills home: first page from the server (filtered by the URL), then the client uploads and polls.
export default async function BillsPage({ searchParams }: { searchParams: SearchParams }) {
  const { workspaceId } = await requireWorkspace();
  const sp = await searchParams;
  const asked: BillFilters = {
    month: one(sp.month),
    status: one(sp.status),
    category: one(sp.category),
    q: one(sp.q),
  };
  // A hand-edited URL with a bad filter shows everything rather than an error page.
  const valid = billListQuerySchema.safeParse(
    Object.fromEntries(Object.entries(asked).filter(([, v]) => v)),
  ).success;
  const filters = valid ? asked : { month: "", status: "", category: "", q: "" };
  const page = await listBills({ db }, workspaceId, filters);

  const initial: BillPage = {
    bills: page.bills.map((r) => ({
      id: r.id,
      status: r.status,
      failureReason: r.failureReason,
      createdAt: r.createdAt.toISOString(),
      fileId: r.fileId,
      fileName: r.fileName,
      vendorName: r.vendorName,
      total: r.total,
      invoiceDate: r.invoiceDate,
      category: r.category,
    })),
    nextCursor: page.nextCursor,
    needsReview: page.needsReview,
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <BillsBoard initial={initial} filters={filters} />
    </main>
  );
}
