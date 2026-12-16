import type { NormalizedBill, ValidationIssue } from "./extraction";
import {
  CGST_SGST_TOLERANCE_PAISE,
  GST_RATES_BP,
  MAX_BILL_AGE_MONTHS,
  MIN_KEY_FIELD_CONFIDENCE,
  TOTAL_TOLERANCE_PAISE,
} from "./gst-config";
import { gstinIssue, gstinStateCode } from "./gstin";
import { formatPaise, type Paise } from "./money";

export type ValidationContext = {
  /** The workspace's own GST state code, if set. Decides intra- vs inter-state. */
  workspaceStateCode: string | null;
  /** Today as YYYY-MM-DD in India (the worker computes it in Asia/Kolkata). */
  today: string;
};

const GSTIN_MESSAGES = {
  GSTIN_FORMAT: "GSTIN isn't 15 characters in the GSTIN pattern",
  GSTIN_STATE: "GSTIN starts with a state code that doesn't exist",
  GSTIN_CHECKSUM: "GSTIN check character is wrong (likely misread)",
} as const;

const sum = (xs: (Paise | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);

/** YYYY-MM-DD minus n months, clamped to the month's last day. */
function monthsBefore(today: string, n: number): string {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 - n, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

/**
 * Plain-code checks on an extracted bill (PRD F4). The model reads; this decides whether to trust it.
 * Returns every problem found; an empty list means the bill is internally consistent.
 * Duplicates need the database, so the worker adds DUPLICATE_INVOICE itself.
 */
export function validateBill(bill: NormalizedBill, ctx: ValidationContext): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (code: string, message: string, field?: string) =>
    issues.push(field ? { code, message, field } : { code, message });

  // GSTIN
  const gstinProblem = bill.vendorGstin ? gstinIssue(bill.vendorGstin) : null;
  if (gstinProblem) add(gstinProblem, GSTIN_MESSAGES[gstinProblem], "vendorGstin");

  // Negative amounts (credit notes are out of scope for v1)
  const amounts = [
    bill.subtotal,
    bill.cgst,
    bill.sgst,
    bill.igst,
    bill.total,
    ...bill.items.map((i) => i.amount),
  ];
  if (amounts.some((a) => a !== null && a < 0))
    add("NEGATIVE_AMOUNT", "Bill has a negative amount");

  // Totals
  const taxes = sum([bill.cgst, bill.sgst, bill.igst]);
  const itemAmounts = bill.items.map((i) => i.amount);
  const itemsComplete = itemAmounts.length > 0 && itemAmounts.every((a) => a !== null);
  const itemsSum = itemsComplete ? sum(itemAmounts) : null;

  if (
    itemsSum !== null &&
    bill.subtotal !== null &&
    Math.abs(itemsSum - bill.subtotal) > TOTAL_TOLERANCE_PAISE
  ) {
    add(
      "ITEMS_SUBTOTAL_MISMATCH",
      `Items add up to ${formatPaise(itemsSum)} but the subtotal says ${formatPaise(bill.subtotal)}`,
      "subtotal",
    );
  }
  const base = bill.subtotal ?? itemsSum;
  if (bill.total === null) {
    add("MISSING_TOTAL", "No total found on the bill", "total");
  } else if (base !== null && Math.abs(base + taxes - bill.total) > TOTAL_TOLERANCE_PAISE) {
    add(
      "TOTAL_MISMATCH",
      `Subtotal plus tax is ${formatPaise(base + taxes)} but the total says ${formatPaise(bill.total)}`,
      "total",
    );
  } else if (base === null && taxes > 0) {
    // Tax is charged but there's nothing to check it against: a person has to look.
    add("UNVERIFIABLE_TOTAL", "No items or subtotal found, so the tax can't be checked", "total");
  }

  // Tax split
  const cgst = bill.cgst ?? 0;
  const sgst = bill.sgst ?? 0;
  const igst = bill.igst ?? 0;
  const hasSplit = cgst > 0 || sgst > 0;
  if (igst > 0 && hasSplit) add("MIXED_TAX", "Bill charges IGST and CGST/SGST together");
  if (hasSplit && Math.abs(cgst - sgst) > CGST_SGST_TOLERANCE_PAISE) {
    add("CGST_SGST_UNEQUAL", "CGST and SGST should be equal", "cgst");
  }
  if (!bill.vendorGstin && (hasSplit || igst > 0)) {
    add("TAX_WITHOUT_GSTIN", "GST charged but no seller GSTIN found", "vendorGstin");
  }
  if (bill.vendorGstin && !gstinProblem && ctx.workspaceStateCode && (hasSplit || igst > 0)) {
    const sameState = gstinStateCode(bill.vendorGstin) === ctx.workspaceStateCode;
    if (sameState && igst > 0) {
      add(
        "WRONG_TAX_TYPE",
        "Seller is in your state, so the bill should charge CGST + SGST, not IGST",
      );
    } else if (!sameState && hasSplit) {
      add(
        "WRONG_TAX_TYPE",
        "Seller is in another state, so the bill should charge IGST, not CGST + SGST",
      );
    }
  }
  for (const item of bill.items) {
    if (item.gstRateBp !== null && !GST_RATES_BP.includes(item.gstRateBp)) {
      add(
        "UNKNOWN_GST_RATE",
        "This GST rate isn't a standard slab",
        `items.${item.lineNo}.gstRate`,
      );
    }
  }

  // Date
  if (!bill.invoiceDate) {
    add("MISSING_DATE", "No invoice date found", "invoiceDate");
  } else if (bill.invoiceDate > ctx.today) {
    add("DATE_IN_FUTURE", "Invoice date is in the future", "invoiceDate");
  } else if (bill.invoiceDate < monthsBefore(ctx.today, MAX_BILL_AGE_MONTHS)) {
    add("DATE_TOO_OLD", `Invoice is more than ${MAX_BILL_AGE_MONTHS} months old`, "invoiceDate");
  }

  return issues;
}

/** Key fields whose confidence is below the threshold. GSTIN and taxes only count when a GSTIN is present. */
export function lowConfidenceFields(bill: NormalizedBill): string[] {
  const c = bill.confidence;
  const keys: [string, number][] = [
    ["vendorName", c.vendorName],
    ...(bill.vendorGstin ? ([["vendorGstin", c.vendorGstin]] as [string, number][]) : []),
    ["invoiceDate", c.invoiceDate],
    ["total", c.total],
    ...(bill.vendorGstin ? ([["taxes", c.taxes]] as [string, number][]) : []),
  ];
  return keys.filter(([, v]) => v < MIN_KEY_FIELD_CONFIDENCE).map(([k]) => k);
}

/**
 * Try the stronger model once if the cheap one was unsure or its reading doesn't add up.
 * A duplicate isn't a reading problem, so it never escalates.
 */
export function shouldEscalate(bill: NormalizedBill, issues: ValidationIssue[]): boolean {
  return lowConfidenceFields(bill).length > 0 || issues.some((i) => i.code !== "DUPLICATE_INVOICE");
}

/** Ready only when nothing is wrong and every key field is confident; otherwise a person checks it. */
export function decideStatus(
  bill: NormalizedBill,
  issues: ValidationIssue[],
): "ready" | "needs_review" {
  return issues.length === 0 && lowConfidenceFields(bill).length === 0 ? "ready" : "needs_review";
}
