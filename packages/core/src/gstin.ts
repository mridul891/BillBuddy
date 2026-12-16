import { GST_STATE_CODES } from "./gst-config";

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** 2-digit state, 10-char PAN (5 letters, 4 digits, 1 letter), entity number (not 0), "Z", check char. */
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export type GstinIssueCode = "GSTIN_FORMAT" | "GSTIN_STATE" | "GSTIN_CHECKSUM";

/**
 * GSTN's mod-36 check character over the first 14 characters: each character's value is
 * multiplied by 1 or 2 alternately, the product's base-36 digits are summed, and the check
 * character is whatever brings the sum to a multiple of 36.
 */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]!) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36]!;
}

/** First problem with a (normalized) GSTIN, or null if it is valid. Checked in order: format, state, checksum. */
export function gstinIssue(gstin: string): GstinIssueCode | null {
  if (!GSTIN_RE.test(gstin)) return "GSTIN_FORMAT";
  if (!GST_STATE_CODES[gstinStateCode(gstin)]) return "GSTIN_STATE";
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) return "GSTIN_CHECKSUM";
  return null;
}

/** Uppercase and drop spaces/dashes, which appear when the model copies a printed GSTIN. */
export function normalizeGstin(raw: string | null): string | null {
  const s = (raw ?? "").toUpperCase().replace(/[\s-]/g, "");
  return s || null;
}

export const gstinStateCode = (gstin: string) => gstin.slice(0, 2);
