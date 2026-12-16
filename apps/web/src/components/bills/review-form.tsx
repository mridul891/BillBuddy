"use client";

import {
  BILL_CATEGORIES,
  normalizeEdit,
  paiseToInput,
  formatPaise,
  type BillCategory,
  type BillEdit,
  type ValidationIssue,
} from "@billbuddy/core";
import { Button } from "@billbuddy/ui/components/button";
import { Input } from "@billbuddy/ui/components/input";
import { Label } from "@billbuddy/ui/components/label";
import { cn } from "@billbuddy/ui/lib/utils";
import { AlertTriangle, ArrowLeft, ArrowRight, ExternalLink, Loader2, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import type { BillDetail } from "@/server/bills";
import { CATEGORY_LABEL } from "./categories";

type ItemForm = {
  key: string;
  description: string;
  hsn: string;
  quantity: string;
  rate: string;
  gstRatePercent: string;
  amount: string;
};

type Form = {
  vendorName: string;
  vendorGstin: string;
  invoiceNo: string;
  invoiceDate: string;
  subtotal: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  category: BillCategory;
  items: ItemForm[];
};

type Saved = { status: "ready" | "needs_review"; issues: ValidationIssue[]; changes: number };
type ApiError = { error: { code: string; message: string; fields?: { field: string; message: string }[] } };

const bpToPercent = (bp: number | null) =>
  bp === null ? "" : `${Math.floor(bp / 100)}${bp % 100 ? `.${String(bp % 100).padStart(2, "0").replace(/0$/, "")}` : ""}`;
const qtyToInput = (q: string | null) =>
  q === null ? "" : q.includes(".") ? q.replace(/0+$/, "").replace(/\.$/, "") : q;

function formFrom(d: BillDetail): Form {
  const b = d.bill;
  return {
    vendorName: b.vendorName ?? "",
    vendorGstin: b.vendorGstin ?? "",
    invoiceNo: b.invoiceNo ?? "",
    invoiceDate: b.invoiceDate ?? "",
    subtotal: paiseToInput(b.subtotal),
    cgst: paiseToInput(b.cgst),
    sgst: paiseToInput(b.sgst),
    igst: paiseToInput(b.igst),
    total: paiseToInput(b.total),
    category: b.category,
    items: b.items.map((i) => ({
      key: crypto.randomUUID(),
      description: i.description,
      hsn: i.hsn ?? "",
      quantity: qtyToInput(i.qty),
      rate: paiseToInput(i.rate),
      gstRatePercent: bpToPercent(i.gstRateBp),
      amount: paiseToInput(i.amount),
    })),
  };
}

const orNull = (s: string) => (s.trim() ? s.trim() : null);

function toEdit(f: Form, updatedAt: string, acceptAsPrinted: boolean): BillEdit {
  return {
    vendorName: orNull(f.vendorName),
    vendorGstin: orNull(f.vendorGstin),
    invoiceNo: orNull(f.invoiceNo),
    invoiceDate: orNull(f.invoiceDate),
    subtotal: orNull(f.subtotal),
    cgst: orNull(f.cgst),
    sgst: orNull(f.sgst),
    igst: orNull(f.igst),
    total: orNull(f.total),
    category: f.category,
    items: f.items.map((i) => ({
      description: i.description.trim(),
      hsn: orNull(i.hsn),
      quantity: orNull(i.quantity),
      rate: orNull(i.rate),
      gstRatePercent: orNull(i.gstRatePercent),
      amount: orNull(i.amount),
    })),
    acceptAsPrinted,
    expectedUpdatedAt: updatedAt,
  };
}

/** Which inputs a low-confidence key points at ("taxes" covers all three tax fields). */
const LOW_CONFIDENCE_INPUTS: Record<string, string[]> = {
  vendorName: ["vendorName"],
  vendorGstin: ["vendorGstin"],
  invoiceDate: ["invoiceDate"],
  total: ["total"],
  taxes: ["cgst", "sgst", "igst"],
};

const STATUS_TEXT: Record<BillDetail["bill"]["status"], string> = {
  processing: "Still reading this bill",
  needs_review: "Needs review",
  ready: "Ready",
  failed: "Couldn't be read",
};

export function ReviewForm({ initial }: { initial: BillDetail }) {
  const router = useRouter();
  const [detail, setDetail] = useState(initial);
  const [form, setForm] = useState(() => formFrom(initial));
  const [acceptAsPrinted, setAcceptAsPrinted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string; stale?: boolean } | null>(null);

  const { bill, issues, lowConfidence, file } = detail;
  const locked = bill.status === "processing";
  const doubtful = useMemo(
    () => new Set(lowConfidence.flatMap((k) => LOW_CONFIDENCE_INPUTS[k] ?? [])),
    [lowConfidence],
  );
  const issueFor = (field: string) => issues.filter((i) => i.field === field);

  // Live sums, parsed exactly like the server does; nothing is shown while a value doesn't parse.
  const sums = useMemo(() => {
    const { bill: parsed } = normalizeEdit(toEdit(form, bill.updatedAt, false));
    const amounts = parsed.items.map((i) => i.amount);
    const items = amounts.every((a) => a !== null) && amounts.length ? amounts.reduce((a, b) => a! + b!, 0)! : null;
    const base = parsed.subtotal ?? items;
    const taxed =
      base === null ? null : base + (parsed.cgst ?? 0) + (parsed.sgst ?? 0) + (parsed.igst ?? 0);
    return { items, taxed, subtotal: parsed.subtotal, total: parsed.total };
  }, [form, bill.updatedAt]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors(({ [key]: _gone, ...rest }) => {
      void _gone;
      return rest;
    });
  };
  const setItem = (idx: number, key: keyof Omit<ItemForm, "key">, value: string) => {
    setForm((f) => ({ ...f, items: f.items.map((it, i) => (i === idx ? { ...it, [key]: value } : it)) }));
    setFieldErrors(({ [`items.${idx + 1}.${key === "gstRatePercent" ? "gstRate" : key}`]: _gone, ...rest }) => {
      void _gone;
      return rest;
    });
  };
  const addItem = () =>
    setForm((f) => ({
      ...f,
      items: [
        ...f.items,
        { key: crypto.randomUUID(), description: "", hsn: "", quantity: "", rate: "", gstRatePercent: "", amount: "" },
      ],
    }));
  const removeItem = (idx: number) =>
    setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const edit = toEdit(form, bill.updatedAt, acceptAsPrinted && issues.length > 0);
    // Same parser as the server: catch typos before the round trip.
    const local = normalizeEdit(edit).fieldErrors;
    const empty = edit.items.findIndex((i) => !i.description);
    const errors: Record<string, string> = Object.fromEntries(local.map((x) => [x.field ?? "", x.message]));
    if (empty >= 0) errors[`items.${empty + 1}.description`] = "Describe the item";
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      setMessage({ tone: "error", text: "Check the highlighted fields." });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/bills/${bill.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(edit),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as ApiError | null;
        if (body?.error.fields) {
          setFieldErrors(Object.fromEntries(body.error.fields.map((x) => [x.field, x.message])));
        }
        setMessage({
          tone: "error",
          text: body?.error.message ?? "Couldn't save. Try again.",
          stale: res.status === 409,
        });
        return;
      }
      const next = (await res.json()) as BillDetail & { saved: Saved };
      setDetail(next);
      setForm(formFrom(next));
      setAcceptAsPrinted(false);
      setMessage({
        tone: "ok",
        text:
          next.saved.status === "ready"
            ? next.saved.issues.length
              ? "Saved as printed. It stays flagged for your CA."
              : "Saved. All checks pass."
            : "Saved, but some checks still fail. Fix them, or confirm the bill is right as printed.",
      });
      router.refresh();
    } catch {
      setMessage({ tone: "error", text: "Couldn't reach the server. Check your connection and try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2 max-sm:h-11">
          <Link href="/app">
            <ArrowLeft aria-hidden="true" />
            Bills
          </Link>
        </Button>
        {detail.nextReviewId && (
          <Button asChild variant="outline" size="sm" className="max-sm:h-11">
            <Link href={`/app/bills/${detail.nextReviewId}`}>
              Next bill to review
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-2 lg:items-start">
        <BillViewer file={file} />

        <form onSubmit={onSubmit} noValidate className="grid gap-6" aria-labelledby="review-title">
          <div className="grid gap-1">
            <h1 id="review-title" className="text-2xl font-semibold tracking-tight break-words">
              {bill.vendorName ?? file.name ?? "Bill"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {STATUS_TEXT[bill.status]}
              {bill.status === "failed" && bill.failureReason ? `: ${bill.failureReason}. You can fill it in by hand.` : ""}
            </p>
          </div>

          {locked && (
            <p className="flex items-center gap-2 rounded-lg border bg-secondary/50 px-3 py-2 text-sm">
              <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:hidden" />
              This bill is still being read. Come back in a few seconds.
            </p>
          )}

          {issues.length > 0 && (
            <div role="region" aria-label="Checks that failed" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <p className="flex items-center gap-2 font-medium">
                <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                {issues.length === 1 ? "1 check failed" : `${issues.length} checks failed`}
              </p>
              <ul className="mt-1.5 grid gap-1 pl-6 list-disc">
                {issues.map((i, n) => (
                  <li key={`${i.code}-${n}`}>{i.message}</li>
                ))}
              </ul>
            </div>
          )}

          <fieldset disabled={locked || saving} className="grid gap-4 sm:grid-cols-2">
            <legend className="sr-only">Seller and invoice</legend>
            <Field label="Seller" name="vendorName" className="sm:col-span-2" value={form.vendorName} onChange={(v) => set("vendorName", v)} doubtful={doubtful} error={fieldErrors.vendorName} issues={issueFor("vendorName")} autoComplete="organization" />
            <Field label="Seller GSTIN" name="vendorGstin" value={form.vendorGstin} onChange={(v) => set("vendorGstin", v.toUpperCase())} doubtful={doubtful} error={fieldErrors.vendorGstin} issues={issueFor("vendorGstin")} mono maxLength={20} autoCapitalize="characters" spellCheck={false} />
            <Field label="Invoice number" name="invoiceNo" value={form.invoiceNo} onChange={(v) => set("invoiceNo", v)} doubtful={doubtful} error={fieldErrors.invoiceNo} issues={issueFor("invoiceNo")} mono spellCheck={false} />
            <Field label="Invoice date" name="invoiceDate" type="date" value={form.invoiceDate} onChange={(v) => set("invoiceDate", v)} doubtful={doubtful} error={fieldErrors.invoiceDate} issues={issueFor("invoiceDate")} />
            <div className="grid gap-1.5">
              <Label htmlFor="category">Category</Label>
              <select
                id="category"
                value={form.category}
                onChange={(e) => set("category", e.target.value as BillCategory)}
                className="h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 max-sm:h-11 md:text-sm dark:bg-input/30"
              >
                {BILL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>

          <fieldset disabled={locked || saving} className="grid gap-3">
            <legend className="text-sm font-medium">Items</legend>
            {form.items.length === 0 && (
              <p className="text-sm text-muted-foreground">No line items. Add them if the bill lists any.</p>
            )}
            <ol className="grid gap-3">
              {form.items.map((it, idx) => (
                <ItemRow
                  key={it.key}
                  n={idx + 1}
                  item={it}
                  errors={fieldErrors}
                  onChange={(k, v) => setItem(idx, k, v)}
                  onRemove={() => removeItem(idx)}
                />
              ))}
            </ol>
            <div>
              <Button type="button" variant="outline" size="sm" onClick={addItem} className="max-sm:h-11">
                <Plus aria-hidden="true" />
                Add item
              </Button>
            </div>
          </fieldset>

          <fieldset disabled={locked || saving} className="grid gap-4 sm:grid-cols-2">
            <legend className="sr-only">Amounts</legend>
            <Field label="Subtotal" name="subtotal" value={form.subtotal} onChange={(v) => set("subtotal", v)} doubtful={doubtful} error={fieldErrors.subtotal} issues={issueFor("subtotal")} money hint={sums.items !== null && sums.subtotal !== null && sums.items !== sums.subtotal ? `Items add up to ${formatPaise(sums.items)}` : undefined} />
            <Field label="CGST" name="cgst" value={form.cgst} onChange={(v) => set("cgst", v)} doubtful={doubtful} error={fieldErrors.cgst} issues={issueFor("cgst")} money />
            <Field label="SGST" name="sgst" value={form.sgst} onChange={(v) => set("sgst", v)} doubtful={doubtful} error={fieldErrors.sgst} issues={issueFor("sgst")} money />
            <Field label="IGST" name="igst" value={form.igst} onChange={(v) => set("igst", v)} doubtful={doubtful} error={fieldErrors.igst} issues={issueFor("igst")} money />
            <Field label="Total" name="total" className="sm:col-span-2" value={form.total} onChange={(v) => set("total", v)} doubtful={doubtful} error={fieldErrors.total} issues={issueFor("total")} money strong hint={sums.taxed !== null && sums.total !== null && sums.taxed !== sums.total ? `Subtotal plus tax is ${formatPaise(sums.taxed)}` : undefined} />
          </fieldset>

          {issues.length > 0 && !locked && (
            <label className="flex items-start gap-3 rounded-lg border px-3 py-3 text-sm has-[:checked]:border-foreground/40">
              <input
                type="checkbox"
                checked={acceptAsPrinted}
                onChange={(e) => setAcceptAsPrinted(e.target.checked)}
                className="mt-0.5 size-4 accent-foreground"
              />
              <span>
                <span className="font-medium">The bill is right as printed.</span>{" "}
                <span className="text-muted-foreground">
                  Mark it ready anyway. The failed checks stay on it so your CA can see them.
                </span>
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={locked || saving} className="max-sm:h-11 max-sm:w-full">
              {saving && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:hidden" />}
              {saving ? "Saving…" : acceptAsPrinted && issues.length ? "Save as printed" : "Save"}
            </Button>
            <p
              role="status"
              aria-live="polite"
              className={cn("min-h-5 text-sm", message?.tone === "error" ? "text-destructive" : "text-muted-foreground")}
            >
              {message?.text}
              {message?.stale && (
                <>
                  {" "}
                  <button type="button" className="underline underline-offset-2" onClick={() => window.location.reload()}>
                    Reload
                  </button>
                </>
              )}
            </p>
          </div>
        </form>
      </div>
    </>
  );
}

function Field(props: {
  label: string;
  name: string;
  value: string;
  onChange: (v: string) => void;
  doubtful: Set<string>;
  error?: string;
  issues?: ValidationIssue[];
  hint?: string;
  type?: string;
  money?: boolean;
  mono?: boolean;
  strong?: boolean;
  className?: string;
  maxLength?: number;
  autoComplete?: string;
  autoCapitalize?: string;
  spellCheck?: boolean;
}) {
  const id = props.name;
  const check = props.doubtful.has(props.name);
  const notes = [
    props.error,
    ...(props.issues ?? []).map((i) => i.message),
    props.hint,
    check && !props.error ? "Check this against the bill" : undefined,
  ].filter(Boolean) as string[];
  const noteId = `${id}-note`;
  return (
    <div className={cn("grid gap-1.5", props.className)}>
      <Label htmlFor={id} className={cn(props.strong && "font-semibold")}>
        {props.label}
      </Label>
      <Input
        id={id}
        name={props.name}
        type={props.type ?? "text"}
        inputMode={props.money ? "decimal" : undefined}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={notes.length ? noteId : undefined}
        maxLength={props.maxLength}
        autoComplete={props.autoComplete ?? "off"}
        autoCapitalize={props.autoCapitalize}
        spellCheck={props.spellCheck}
        placeholder={props.money ? "0.00" : undefined}
        className={cn(
          "max-sm:h-11",
          (props.money || props.mono) && "font-mono tabular-nums",
          props.strong && "font-semibold",
          check && !props.error && "border-amber-400 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/30",
        )}
      />
      {notes.length > 0 && (
        <p id={noteId} className={cn("text-xs", props.error ? "text-destructive" : check || props.issues?.length ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>
          {notes.join(". ")}
        </p>
      )}
    </div>
  );
}

function ItemRow({
  n,
  item,
  errors,
  onChange,
  onRemove,
}: {
  n: number;
  item: ItemForm;
  errors: Record<string, string>;
  onChange: (k: keyof Omit<ItemForm, "key">, v: string) => void;
  onRemove: () => void;
}) {
  const base = useId();
  const cell = (k: keyof Omit<ItemForm, "key">, label: string, opts: { money?: boolean; className?: string; placeholder?: string } = {}) => {
    const errKey = `items.${n}.${k === "gstRatePercent" ? "gstRate" : k}`;
    const err = errors[errKey];
    const id = `${base}-${k}`;
    return (
      <div className={cn("grid gap-1", opts.className)}>
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          {label}
        </Label>
        <Input
          id={id}
          value={item[k]}
          onChange={(e) => onChange(k, e.target.value)}
          inputMode={opts.money || k === "quantity" || k === "gstRatePercent" ? "decimal" : undefined}
          placeholder={opts.placeholder}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-err` : undefined}
          autoComplete="off"
          className={cn("max-sm:h-11", (opts.money || k !== "description") && "font-mono tabular-nums")}
        />
        {err && (
          <p id={`${id}-err`} className="text-xs text-destructive">
            {err}
          </p>
        )}
      </div>
    );
  };
  return (
    <li className="@container rounded-lg border p-3" aria-label={`Item ${n}`}>
      <div className="flex items-start gap-2">
        <span className="mt-6 w-5 shrink-0 text-xs text-muted-foreground tabular-nums">{n}</span>
        {/* Laid out by the item card's own width (container query), not the window's: the form
            column is narrow beside the bill on desktop and wide on a tablet. */}
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 @lg:grid-cols-[minmax(6rem,1fr)_4.5rem_minmax(6rem,1.2fr)_4.5rem_minmax(7rem,1.4fr)]">
          {cell("description", "Description", { className: "col-span-2 @lg:col-span-5" })}
          {cell("hsn", "HSN/SAC")}
          {cell("quantity", "Qty")}
          {cell("rate", "Rate", { money: true, placeholder: "0.00" })}
          {cell("gstRatePercent", "GST %", { placeholder: "18" })}
          {cell("amount", "Amount", { money: true, className: "col-span-2 @lg:col-span-1", placeholder: "0.00" })}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onRemove}
          aria-label={`Remove item ${n}`}
          className="mt-5 shrink-0 max-sm:size-11"
        >
          <X aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

/** The original beside the form. Browsers show JPG, PNG and PDF; HEIC only in Safari, so it gets a link. */
function BillViewer({ file }: { file: BillDetail["file"] }) {
  const frame = "overflow-hidden rounded-xl border bg-secondary/40 lg:sticky lg:top-20";
  if (!file.url) {
    return <div className={cn(frame, "grid h-64 place-items-center text-sm text-muted-foreground")}>The file is still uploading.</div>;
  }
  const open = (
    <a href={file.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm underline underline-offset-2">
      Open the original
      <ExternalLink aria-hidden="true" className="size-3.5" />
    </a>
  );
  if (file.mime === "application/pdf") {
    return (
      <div className={frame}>
        <iframe src={file.url} title={`Bill: ${file.name ?? "PDF"}`} className="h-[50vh] w-full lg:h-[calc(100dvh-8rem)]" />
        <div className="border-t bg-background px-3">{open}</div>
      </div>
    );
  }
  if (file.mime === "image/heic") {
    return (
      <div className={cn(frame, "grid h-64 place-items-center gap-2 p-6 text-center text-sm text-muted-foreground")}>
        <p>This is an iPhone photo (HEIC), which most browsers can't show here.</p>
        {open}
      </div>
    );
  }
  return (
    <div className={frame}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a 5-minute signed URL; next/image would cache and proxy it */}
      <img src={file.url} alt={`Bill: ${file.name ?? "photo"}`} className="max-h-[45vh] w-full object-contain lg:max-h-[calc(100dvh-8rem)]" />
      <div className="border-t bg-background px-3">{open}</div>
    </div>
  );
}
