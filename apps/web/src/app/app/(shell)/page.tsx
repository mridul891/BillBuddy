import type { Metadata } from "next";
import { BillsBoard, type BillRow } from "@/components/bills/bills-board";
import { db } from "@/server/db";
import { requireWorkspace } from "@/server/session";
import { listBills } from "@/server/uploads";

export const metadata: Metadata = { title: "Bills · BillBuddy" };

// Bills home: first page of bills from the server, then the client uploads and polls.
export default async function BillsPage() {
  const { workspaceId } = await requireWorkspace();
  const rows = await listBills({ db }, workspaceId);
  const initialBills: BillRow[] = rows.map((r) => ({
    id: r.id,
    status: r.status,
    failureReason: r.failureReason,
    createdAt: r.createdAt.toISOString(),
    fileId: r.fileId,
    fileName: r.fileName,
    vendorName: r.vendorName,
    total: r.total,
  }));

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <BillsBoard initialBills={initialBills} />
    </main>
  );
}
