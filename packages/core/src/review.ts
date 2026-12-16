import { z } from "zod";
import { BILL_CATEGORIES } from "./gst-config";
import { monthSchema } from "./uploads";
import {
  normalizeExtraction,
  type BillExtraction,
  type NormalizedBill,
  type NormalizedItem,
  type ValidationIssue,
} from "./extraction";

const text = (max: number) => z.string().max(max).nullable();
const amount = z.string().max(24).nullable();

const itemEditSchema = z.object({
  description: z.string().trim().min(1, "Describe the item").max(500),
  hsn: text(16),
  quantity: text(16),
  rate: amount,
  gstRatePercent: text(8),
  amount,
});

/**
 * What the review form sends (PATCH /api/bills/:id). Same shape as the model's answer: amounts are
 * the strings a person typed, parsed into paise by the same code, so a human edit and a model read
 * go through identical rules.
 */
export const billEditSchema = z.object({
  vendorName: text(200),
  vendorGstin: text(20),
  invoiceNo: text(60),
  invoiceDate: text(10),
  subtotal: amount,
  cgst: amount,
  sgst: amount,
  igst: amount,
  total: amount,
  category: z.enum(BILL_CATEGORIES),
  items: z.array(itemEditSchema).max(200),
  /** The person confirms the bill is right as printed even though a check fails. */
  acceptAsPrinted: z.boolean().default(false),
  /** `updatedAt` the form loaded; a newer one means someone else saved first (409). */
  expectedUpdatedAt: z.iso.datetime(),
});
export type BillEdit = z.input<typeof billEditSchema>;

/** A bill's stored values, without the model's confidence. Used to compare before and after. */
export type BillValues = Omit<NormalizedBill, "confidence">;

const FULL_CONFIDENCE = {
  vendorName: 1,
  vendorGstin: 1,
  invoiceNo: 1,
  invoiceDate: 1,
  total: 1,
  taxes: 1,
};

const QTY_RE = /^\d+(\.\d{1,3})?$/;

/**
 * Parse a form submission. Values a person typed but that don't parse come back as field errors
 * (the form shows them inline); they are never stored as null and flagged later.
 */
export function normalizeEdit(edit: BillEdit): {
  bill: NormalizedBill;
  fieldErrors: ValidationIssue[];
} {
  const asExtraction: BillExtraction = {
    vendorName: edit.vendorName,
    vendorGstin: edit.vendorGstin,
    invoiceNo: edit.invoiceNo,
    invoiceDate: edit.invoiceDate,
    items: edit.items.map((it) => ({
      description: it.description,
      hsn: it.hsn,
      quantity: it.quantity,
      rate: it.rate,
      gstRatePercent: it.gstRatePercent,
      amount: it.amount,
    })),
    subtotal: edit.subtotal,
    cgst: edit.cgst,
    sgst: edit.sgst,
    igst: edit.igst,
    total: edit.total,
    category: edit.category,
    confidence: FULL_CONFIDENCE,
  };
  const { bill, issues } = normalizeExtraction(asExtraction);
  const fieldErrors = issues.map((i) => ({ ...i, message: friendly(i) }));
  // Column sizes: a GSTIN has 15 characters, an HSN/SAC code at most 8 digits.
  if (bill.vendorGstin && bill.vendorGstin.length > 15) {
    fieldErrors.push({ code: "TOO_LONG", message: "A GSTIN has 15 characters", field: "vendorGstin" });
  }
  bill.items.forEach((it, i) => {
    it.hsn = cleanHsn(it.hsn);
    if (it.hsn && it.hsn.length > 8) {
      fieldErrors.push({ code: "TOO_LONG", message: "HSN codes have up to 8 digits", field: `items.${i + 1}.hsn` });
    }
  });
  edit.items.forEach((it, i) => {
    const q = it.quantity?.trim();
    if (q && !QTY_RE.test(q)) {
      fieldErrors.push({
        code: "UNREADABLE_QTY",
        message: "Use a number like 2 or 2.5",
        field: `items.${i + 1}.quantity`,
      });
    }
  });
  return { bill, fieldErrors };
}

function friendly(i: ValidationIssue): string {
  if (i.code === "UNREADABLE_AMOUNT") return "Use an amount like 1,234.50";
  if (i.code === "UNREADABLE_DATE") return "Pick a real date";
  if (i.code === "UNREADABLE_RATE") return "Use a rate like 18 or 2.5";
  return i.message;
}

/** "2.000" -> "2", "2.500" -> "2.5": the numeric column pads to 3 decimals. */
export function canonicalQty(qty: string | null): string | null {
  if (qty === null) return null;
  return qty.includes(".") ? qty.replace(/0+$/, "").replace(/\.$/, "") : qty;
}

export type Correction = { field: string; oldValue: unknown; newValue: unknown };

const SCALAR_FIELDS = [
  "vendorName",
  "vendorGstin",
  "invoiceNo",
  "invoiceDate",
  "subtotal",
  "cgst",
  "sgst",
  "igst",
  "total",
  "category",
] as const;

const ITEM_FIELDS = ["description", "hsn", "qty", "rate", "gstRateBp", "amount"] as const;

const itemValue = (it: NormalizedItem) => ({
  description: it.description,
  hsn: it.hsn,
  qty: canonicalQty(it.qty),
  rate: it.rate,
  gstRateBp: it.gstRateBp,
  amount: it.amount,
});

/**
 * One entry per changed field, for the `corrections` table: what the model (or an earlier edit)
 * said and what the person changed it to. Line items are compared by position.
 */
export function diffBill(before: BillValues, after: BillValues): Correction[] {
  const out: Correction[] = [];
  for (const f of SCALAR_FIELDS) {
    if (before[f] !== after[f]) out.push({ field: f, oldValue: before[f], newValue: after[f] });
  }
  const n = Math.max(before.items.length, after.items.length);
  for (let i = 0; i < n; i++) {
    const a = before.items[i];
    const b = after.items[i];
    const line = `items.${i + 1}`;
    if (!a || !b) {
      out.push({ field: line, oldValue: a ? itemValue(a) : null, newValue: b ? itemValue(b) : null });
      continue;
    }
    const [va, vb] = [itemValue(a), itemValue(b)];
    for (const f of ITEM_FIELDS) {
      if (va[f] !== vb[f]) out.push({ field: `${line}.${f}`, oldValue: va[f], newValue: vb[f] });
    }
  }
  return out;
}

/** After a person saves: ready if the checks pass, or if they confirm the bill is right as printed. */
export function reviewedStatus(
  issues: ValidationIssue[],
  acceptAsPrinted: boolean,
): "ready" | "needs_review" {
  return issues.length === 0 || acceptAsPrinted ? "ready" : "needs_review";
}

/** Today's date in India (YYYY-MM-DD), for date checks and the daily budget. */
export function indiaToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

/** HSN/SAC code with dots and spaces removed ("8472.10" -> "847210"); null if nothing is left. */
export function cleanHsn(raw: string | null): string | null {
  if (raw === null) return null;
  return raw.replace(/[^0-9A-Za-z]/g, "") || null;
}

export const BILL_STATUSES = ["processing", "needs_review", "ready", "failed"] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

/** Query string of GET /api/bills and the bills page. */
export const billListQuerySchema = z.object({
  month: monthSchema.optional(),
  category: z.enum(BILL_CATEGORIES).optional(),
  status: z.enum(BILL_STATUSES).optional(),
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => v || undefined),
  cursor: z.string().max(200).optional(),
});
export type BillListQuery = z.infer<typeof billListQuerySchema>;
