import { z } from "zod";
import { BILL_CATEGORIES } from "./gst-config";
import { normalizeGstin } from "./gstin";
import { toPaise, type Paise } from "./money";

/**
 * What the model returns for one bill. Money comes back as the printed string, never a number:
 * the model copies digits, and code (toPaise) does the conversion, so no float ever touches money.
 * Every field is required but nullable, as structured outputs need; null means "not on the bill".
 */
const amount = z
  .string()
  .nullable()
  .describe('Rupee amount exactly as printed, e.g. "1,234.50". null if not shown.');
const confidence = z.number().min(0).max(1);

export const extractedItemSchema = z.object({
  description: z.string(),
  hsn: z.string().nullable().describe("HSN or SAC code if printed"),
  quantity: z.string().nullable().describe('Quantity as printed, digits only, e.g. "2" or "2.5"'),
  rate: amount.describe("Unit price before tax"),
  gstRatePercent: z
    .string()
    .nullable()
    .describe('Total GST rate for the line in percent, e.g. "18"'),
  amount: amount.describe("Line amount before tax"),
});

export const billExtractionSchema = z.object({
  vendorName: z.string().nullable(),
  vendorGstin: z.string().nullable().describe("Seller's 15-character GSTIN, not the buyer's"),
  invoiceNo: z.string().nullable(),
  invoiceDate: z.string().nullable().describe("Invoice date as YYYY-MM-DD"),
  items: z.array(extractedItemSchema),
  subtotal: amount.describe("Taxable value before GST"),
  cgst: amount,
  sgst: amount.describe("SGST or UTGST"),
  igst: amount,
  total: amount.describe("Grand total payable, after round-off"),
  category: z.enum(BILL_CATEGORIES),
  confidence: z
    .object({
      vendorName: confidence,
      vendorGstin: confidence,
      invoiceNo: confidence,
      invoiceDate: confidence,
      total: confidence,
      taxes: confidence,
    })
    .describe(
      "How sure you are of each value, 0 to 1. Use low values for blurry or guessed fields.",
    ),
});
export type BillExtraction = z.infer<typeof billExtractionSchema>;
export type ExtractionConfidence = BillExtraction["confidence"];

/** A validation or extraction problem, stored on the bill and shown in review. */
export type ValidationIssue = { code: string; message: string; field?: string };

export type NormalizedItem = {
  lineNo: number;
  description: string;
  hsn: string | null;
  /** Exact decimal as a string (numeric column); not money. */
  qty: string | null;
  rate: Paise | null;
  gstRateBp: number | null;
  amount: Paise | null;
};

export type NormalizedBill = {
  vendorName: string | null;
  vendorGstin: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  subtotal: Paise | null;
  cgst: Paise | null;
  sgst: Paise | null;
  igst: Paise | null;
  total: Paise | null;
  category: BillExtraction["category"];
  confidence: ExtractionConfidence;
  items: NormalizedItem[];
};

const PERCENT_RE = /^(\d{1,2})(?:\.(\d{1,2}))?$/;

/** "18" / "18%" / "2.5" -> basis points (1800, 250). null if it isn't a plain percentage. */
export function percentToBp(raw: string): number | null {
  const m = PERCENT_RE.exec(raw.replace(/\s|%/g, ""));
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

const blank = (s: string | null | undefined) => {
  const t = (s ?? "").trim();
  return t || null;
};

function isoDate(raw: string | null): string | null | "invalid" {
  const s = blank(raw);
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return "invalid";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  const roundTrips =
    date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
  return roundTrips ? s : "invalid";
}

/**
 * Convert the model's strings into typed values: paise, basis points, ISO dates, a clean GSTIN.
 * Anything that doesn't parse becomes null plus an issue, so a misread value is reviewed, never guessed.
 */
export function normalizeExtraction(raw: BillExtraction): {
  bill: NormalizedBill;
  issues: ValidationIssue[];
} {
  const issues: ValidationIssue[] = [];
  const money = (value: string | null, field: string): Paise | null => {
    const s = blank(value);
    if (!s) return null;
    try {
      return toPaise(s);
    } catch {
      issues.push({ code: "UNREADABLE_AMOUNT", message: "Couldn't read this amount", field });
      return null;
    }
  };

  const date = isoDate(raw.invoiceDate);
  if (date === "invalid") {
    issues.push({
      code: "UNREADABLE_DATE",
      message: "Couldn't read the invoice date",
      field: "invoiceDate",
    });
  }

  const items = raw.items.map((it, i): NormalizedItem => {
    const qty = blank(it.quantity);
    const rate = blank(it.gstRatePercent);
    const gstRateBp = rate ? percentToBp(rate) : null;
    if (rate && gstRateBp === null) {
      issues.push({
        code: "UNREADABLE_RATE",
        message: "Couldn't read this GST rate",
        field: `items.${i + 1}.gstRate`,
      });
    }
    return {
      lineNo: i + 1,
      description: it.description.trim(),
      hsn: blank(it.hsn),
      qty: qty && /^\d+(\.\d{1,3})?$/.test(qty) ? qty : null,
      rate: money(it.rate, `items.${i + 1}.rate`),
      gstRateBp,
      amount: money(it.amount, `items.${i + 1}.amount`),
    };
  });

  const bill: NormalizedBill = {
    vendorName: blank(raw.vendorName),
    vendorGstin: normalizeGstin(raw.vendorGstin),
    invoiceNo: blank(raw.invoiceNo),
    invoiceDate: date === "invalid" ? null : date,
    subtotal: money(raw.subtotal, "subtotal"),
    cgst: money(raw.cgst, "cgst"),
    sgst: money(raw.sgst, "sgst"),
    igst: money(raw.igst, "igst"),
    total: money(raw.total, "total"),
    category: raw.category,
    confidence: raw.confidence,
    items,
  };
  return { bill, issues };
}
