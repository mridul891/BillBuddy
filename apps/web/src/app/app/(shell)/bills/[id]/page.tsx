import { NotFoundError } from "@billbuddy/core";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ReviewForm } from "@/components/bills/review-form";
import { getBill } from "@/server/bills";
import { requireWorkspace } from "@/server/session";
import { uploadDeps } from "@/server/upload-deps";

export const metadata: Metadata = { title: "Review bill" };

export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const { workspaceId } = await requireWorkspace();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const detail = await getBill(uploadDeps, workspaceId, id.data).catch((err: unknown) => {
    if (err instanceof NotFoundError) notFound();
    throw err;
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      {/* key: a different bill (Next bill) gets a fresh form instead of the previous one's state */}
      <ReviewForm key={detail.bill.id} initial={detail} />
    </main>
  );
}
