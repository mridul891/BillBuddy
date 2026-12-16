"use client";

import { BILL_CATEGORIES, formatPaise, type BillCategory } from "@billbuddy/core";
import { Button } from "@billbuddy/ui/components/button";
import { cn } from "@billbuddy/ui/lib/utils";
import { Input } from "@billbuddy/ui/components/input";
import { AlertTriangle, ArrowRight, Download, FileText, Loader2, Search, Upload } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { checkFile, declaredMime, postJson, putWithProgress, sha256Hex } from "@/lib/upload-client";
import { CATEGORY_LABEL } from "./categories";

export type BillRow = {
  id: string;
  status: "processing" | "needs_review" | "ready" | "failed";
  failureReason: string | null;
  createdAt: string;
  fileId: string;
  fileName: string | null;
  /** Filled in by extraction; null while processing or if the model couldn't read it. */
  vendorName: string | null;
  /** Integer paise. */
  total: number | null;
  invoiceDate: string | null;
  category: string | null;
};

/** One page of GET /api/bills. */
export type BillPage = { bills: BillRow[]; nextCursor: string | null; needsReview: number };

/** List filters, as they appear in the URL (empty string = not set). */
export type BillFilters = { month: string; status: string; category: string; q: string };

const queryString = (f: Partial<BillFilters> & { cursor?: string }) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  return p.toString();
};

type Pending = { key: string; name: string; progress: number; error: string | null };
type SignResult =
  | { status: "upload"; fileId: string; uploadUrl: string; headers: Record<string, string> }
  | { status: "duplicate"; fileId: string; billId: string };
type JobStatus = {
  status: "queued" | "active" | "succeeded" | "failed";
  error: string | null;
  count: number | null;
  downloadUrl: string | null;
};

const STATUS_LABEL: Record<BillRow["status"], string> = {
  processing: "Processing",
  needs_review: "Needs review",
  ready: "Ready",
  failed: "Failed",
};

const STATUS_CLASS: Record<BillRow["status"], string> = {
  processing: "bg-secondary text-secondary-foreground",
  needs_review: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  ready: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  failed: "bg-destructive/10 text-destructive",
};

const POLL_MS = 2_500;
const thisMonth = () => new Date().toISOString().slice(0, 7);
const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });

export function BillsBoard({ initial, filters }: { initial: BillPage; filters: BillFilters }) {
  // First page (re-read while polling) and rows added by "Show more" (kept until filters change).
  const [firstPage, setFirstPage] = useState(initial.bills);
  const [more, setMore] = useState<BillRow[]>([]);
  const [nextCursor, setNextCursor] = useState(initial.nextCursor);
  const [needsReview, setNeedsReview] = useState(initial.needsReview);
  const [loadingMore, setLoadingMore] = useState(false);
  const filtered = Object.values(filters).some(Boolean);

  // New filters (or a refresh) bring a new first page from the server: adopt it. Done during
  // render instead of remounting, so the search box keeps focus while you type.
  const [shown, setShown] = useState(initial);
  if (initial !== shown) {
    setShown(initial);
    setFirstPage(initial.bills);
    setMore([]);
    setNextCursor(initial.nextCursor);
    setNeedsReview(initial.needsReview);
  }
  const [pending, setPending] = useState<Pending[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const qs = queryString(filters);
  const firstIds = new Set(firstPage.map((b) => b.id));
  const bills = [...firstPage, ...more.filter((b) => !firstIds.has(b.id))];

  // Re-read the first page for the current filters (new uploads, finished processing).
  const latestQs = useRef(qs);
  useEffect(() => {
    latestQs.current = qs;
  }, [qs]);
  const refresh = useCallback(async () => {
    const res = await fetch(`/api/bills?${qs}`, { cache: "no-store" });
    if (!res.ok) return;
    const page = (await res.json()) as BillPage;
    if (latestQs.current !== qs) return; // filters changed while this was in flight
    setFirstPage(page.bills);
    setNeedsReview(page.needsReview);
  }, [qs]);

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/bills?${queryString({ ...filters, cursor: nextCursor })}`, { cache: "no-store" });
      if (!res.ok) return;
      const page = (await res.json()) as BillPage;
      setMore((old) => [...old, ...page.bills]);
      setNextCursor(page.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }

  // Poll only while something is processing and the tab is visible.
  const processing = bills.some((b) => b.status === "processing");
  useEffect(() => {
    if (!processing) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [processing, refresh]);

  const patch = (key: string, p: Partial<Pending>) =>
    setPending((list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));

  async function uploadOne(file: File) {
    const key = crypto.randomUUID();
    const problem = checkFile(file);
    setPending((list) => [...list, { key, name: file.name, progress: 0, error: problem }]);
    if (problem) return;
    try {
      const sign = await postJson<SignResult>("/api/uploads/sign", {
        name: file.name,
        mime: declaredMime(file),
        bytes: file.size,
        sha256: await sha256Hex(file),
      });
      if (sign.status === "duplicate") {
        setPending((list) => list.filter((x) => x.key !== key));
        setNotice(`${file.name} is already in your bills.`);
        return;
      }
      await putWithProgress(sign.uploadUrl, file, sign.headers, (f) => patch(key, { progress: f }));
      await postJson("/api/bills", { fileId: sign.fileId });
      setPending((list) => list.filter((x) => x.key !== key));
      await refresh();
    } catch (err) {
      patch(key, { error: err instanceof Error ? err.message : "Upload failed" });
    }
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    setNotice(null);
    // One at a time keeps progress honest on slow phone connections.
    void picked.reduce((p, f) => p.then(() => uploadOne(f)), Promise.resolve());
  }

  async function openFile(fileId: string) {
    // Open the tab synchronously so pop-up blockers allow it, then point it at the signed URL.
    const tab = window.open("", "_blank");
    const res = await fetch(`/api/files/${fileId}/url`);
    if (res.ok && tab) tab.location.href = ((await res.json()) as { url: string }).url;
    else tab?.close();
  }

  const empty = bills.length === 0 && pending.length === 0 && !filtered;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Bills</h1>
          <p className="text-sm text-muted-foreground">
            Every bill you add, read and checked against GST rules.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {bills.length > 0 && <MonthDownload />}
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/heic,.heic,.heif,application/pdf"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={onPick}
          />
          <Button onClick={() => inputRef.current?.click()} className="max-sm:h-11">
            <Upload aria-hidden="true" />
            Upload a bill
          </Button>
        </div>
      </div>

      <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm text-muted-foreground">
        {notice}
      </p>

      {needsReview > 0 && filters.status !== "needs_review" && (
        <Link
          href="/app?status=needs_review"
          className="mt-2 flex min-h-11 items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/70"
        >
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
          <span className="flex-1">
            {needsReview === 1 ? "1 bill needs" : `${needsReview} bills need`} a quick check before it goes to your CA.
          </span>
          <span className="inline-flex items-center gap-1 font-medium">
            Review
            <ArrowRight aria-hidden="true" className="size-4" />
          </span>
        </Link>
      )}

      {(bills.length > 0 || filtered) && <FilterBar filters={filters} />}

      {empty ? (
        <section
          aria-labelledby="empty-title"
          className="mt-5 grid place-items-center rounded-xl border border-dashed px-6 py-20 text-center"
        >
          <div className="grid max-w-sm justify-items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-secondary text-muted-foreground">
              <FileText aria-hidden="true" className="size-5" />
            </span>
            <h2 id="empty-title" className="text-base font-medium">
              No bills yet
            </h2>
            <p className="text-sm text-pretty text-muted-foreground">
              Add a photo or PDF of a bill: JPG, PNG, HEIC or PDF, up to 10 MB. BillBuddy reads the
              vendor, GSTIN and tax split, checks the totals, and files it for your CA.
            </p>
          </div>
        </section>
      ) : bills.length === 0 && pending.length === 0 ? (
        <div className="mt-4 grid place-items-center gap-2 rounded-xl border border-dashed px-6 py-14 text-center text-sm text-muted-foreground">
          <p>No bills match these filters.</p>
          <Link href="/app" className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-2">
            Clear filters
          </Link>
        </div>
      ) : (
        <ul className="mt-4 divide-y rounded-xl border">
          {pending.map((p) => (
            <li key={p.key} className="flex items-center gap-4 px-4 py-3">
              <span className="min-w-0 flex-1 truncate text-sm" title={p.name}>
                {p.name}
              </span>
              {p.error ? (
                <span className="text-sm text-destructive">{p.error}</span>
              ) : (
                <span className="flex items-center gap-3 text-sm text-muted-foreground tabular-nums">
                  <span className="h-1.5 w-24 overflow-hidden rounded-full bg-secondary">
                    <span
                      className="block h-full origin-left bg-primary transition-transform duration-150"
                      style={{ transform: `scaleX(${p.progress})` }}
                    />
                  </span>
                  {Math.round(p.progress * 100)}%
                </span>
              )}
            </li>
          ))}
          {bills.map((b) => (
            <li
              key={b.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2 sm:flex sm:flex-wrap"
            >
              {/* Phones: name and total on the first line, date, status and Open on the second. */}
              {b.status === "processing" ? (
                <span className="grid min-h-11 min-w-0 flex-1 content-center" title={b.fileName ?? undefined}>
                  <span className="truncate text-sm">{b.fileName ?? "Bill"}</span>
                </span>
              ) : (
                <Link
                  href={`/app/bills/${b.id}`}
                  className="group grid min-h-11 min-w-0 flex-1 content-center gap-0.5 rounded-md outline-offset-2"
                  title={b.vendorName ?? b.fileName ?? undefined}
                >
                  <span className="truncate text-sm font-medium underline-offset-2 group-hover:underline">
                    {b.vendorName ?? b.fileName ?? "Bill"}
                  </span>
                  {b.category && b.category in CATEGORY_LABEL && (
                    <span className="truncate text-xs text-muted-foreground">
                      {CATEGORY_LABEL[b.category as BillCategory]}
                    </span>
                  )}
                </Link>
              )}
              <span className="text-right font-mono text-sm tabular-nums">
                {b.total !== null ? formatPaise(b.total) : ""}
              </span>
              <span className="col-span-2 flex items-center gap-4 sm:contents">
                <span
                  className="text-sm text-muted-foreground tabular-nums"
                  title={b.invoiceDate ? "Invoice date" : "Uploaded"}
                >
                  {dateFmt.format(new Date(b.invoiceDate ?? b.createdAt))}
                </span>
                <span
                  className={cn(
                    "inline-flex w-28 items-center justify-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
                    STATUS_CLASS[b.status],
                  )}
                  title={b.failureReason ?? undefined}
                >
                  {b.status === "processing" && (
                    <Loader2
                      aria-hidden="true"
                      className="size-3 animate-spin motion-reduce:hidden"
                    />
                  )}
                  {STATUS_LABEL[b.status]}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto max-sm:h-11 sm:ml-0"
                  onClick={() => void openFile(b.fileId)}
                >
                  Open
                </Button>
              </span>
              {b.status === "failed" && b.failureReason && (
                <p className="col-span-2 basis-full text-xs text-destructive">{b.failureReason}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {nextCursor && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" onClick={() => void loadMore()} disabled={loadingMore} className="max-sm:h-11">
            {loadingMore && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:hidden" />}
            Show more
          </Button>
        </div>
      )}
    </>
  );
}

/** Zip this month's originals in the background, then offer the link. */
function MonthDownload() {
  const [job, setJob] = useState<{ id: string } & Partial<JobStatus>>();
  const [error, setError] = useState<string | null>(null);
  const running = job && job.status !== "succeeded" && job.status !== "failed";

  useEffect(() => {
    if (!job || !running) return;
    const id = setInterval(async () => {
      const res = await fetch(`/api/jobs/${job.id}`, { cache: "no-store" });
      if (res.ok) setJob({ id: job.id, ...((await res.json()) as JobStatus) });
    }, 1_500);
    return () => clearInterval(id);
  }, [job, running]);

  async function start() {
    setError(null);
    try {
      const { jobId } = await postJson<{ jobId: string }>("/api/downloads", { month: thisMonth() });
      setJob({ id: jobId, status: "queued" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start the download");
    }
  }

  if (job?.status === "succeeded") {
    return job.downloadUrl ? (
      <Button asChild variant="outline" className="max-sm:h-11">
        <a href={job.downloadUrl}>
          <Download aria-hidden="true" />
          Save zip ({job.count})
        </a>
      </Button>
    ) : (
      <span className="self-center text-sm text-muted-foreground">No checked files this month</span>
    );
  }
  return (
    <>
      <Button
        variant="outline"
        disabled={running}
        onClick={() => void start()}
        className="max-sm:h-11"
      >
        {running ? (
          <Loader2 aria-hidden="true" className="animate-spin motion-reduce:hidden" />
        ) : (
          <Download aria-hidden="true" />
        )}
        {running ? "Zipping…" : "This month's originals"}
      </Button>
      {(error || job?.status === "failed") && (
        <span className="self-center text-sm text-destructive">
          {error ?? job?.error ?? "Download failed"}
        </span>
      )}
    </>
  );
}

const STATUS_FILTERS = [
  ["", "All"],
  ["needs_review", "Needs review"],
  ["ready", "Ready"],
  ["processing", "Processing"],
  ["failed", "Failed"],
] as const;

const SELECT_CLASS =
  "h-9 rounded-md border border-input bg-transparent px-2.5 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 max-sm:h-11 md:text-sm dark:bg-input/30";

/** Filters live in the URL, so a filtered view can be shared, bookmarked and survives a reload. */
function FilterBar({ filters }: { filters: BillFilters }) {
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(filters.q);
  // Follow the URL when it changes from elsewhere (e.g. "Clear filters"), not while typing.
  const [urlQ, setUrlQ] = useState(filters.q);
  if (filters.q !== urlQ) {
    setUrlQ(filters.q);
    if (q.trim() !== filters.q) setQ(filters.q);
  }
  const go = useCallback(
    (next: Partial<BillFilters>) => {
      const s = queryString({ ...filters, ...next });
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [filters, pathname, router],
  );

  // Search as you type, after a short pause.
  useEffect(() => {
    if (q.trim() === filters.q) return;
    const id = setTimeout(() => go({ q: q.trim() }), 300);
    return () => clearTimeout(id);
  }, [q, filters.q, go]);

  return (
    <div role="search" className="mt-2 flex flex-wrap items-center gap-2">
      <div className="relative min-w-48 flex-1">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label="Search by seller"
          placeholder="Search by seller"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="pl-8 max-sm:h-11"
        />
      </div>
      <select
        aria-label="Status"
        value={filters.status}
        onChange={(e) => go({ status: e.target.value })}
        className={SELECT_CLASS}
      >
        {STATUS_FILTERS.map(([v, label]) => (
          <option key={v} value={v}>
            {v ? label : "All statuses"}
          </option>
        ))}
      </select>
      <select
        aria-label="Category"
        value={filters.category}
        onChange={(e) => go({ category: e.target.value })}
        className={SELECT_CLASS}
      >
        <option value="">All categories</option>
        {BILL_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABEL[c]}
          </option>
        ))}
      </select>
      <Input
        type="month"
        aria-label="Month"
        value={filters.month}
        onChange={(e) => go({ month: e.target.value })}
        className="w-auto max-sm:h-11"
      />
    </div>
  );
}
