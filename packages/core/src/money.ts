import { ValidationError } from "./errors";

/** Integer number of paise (1 rupee = 100 paise). Never a float. */
export type Paise = number;

const AMOUNT_RE = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Parse a rupee amount as printed on a bill ("1,234.50", "₹ 99", "12,34,567.89") into paise.
 * Works on the string digits directly instead of `parseFloat(x) * 100`, which drifts
 * (e.g. 1.15 * 100 = 114.99999999999999).
 */
export function toPaise(input: string): Paise {
  const cleaned = input.trim().replace(/^₹\s*/, "").replace(/,/g, "");
  const match = AMOUNT_RE.exec(cleaned);
  if (!match) {
    throw new ValidationError(`Not a valid rupee amount: ${JSON.stringify(input)}`);
  }
  const [, sign, rupees = "0", fraction = ""] = match;
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise)) {
    throw new ValidationError("Amount is too large");
  }
  return sign ? -paise : paise;
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format paise for display with Indian digit grouping: 123456789 -> "₹12,34,567.89". */
export function formatPaise(paise: Paise): string {
  if (!Number.isSafeInteger(paise)) {
    throw new ValidationError(`Paise must be an integer, got ${paise}`);
  }
  const abs = Math.abs(paise);
  // Format rupees and paise separately so no float division is involved.
  const rupees = Math.floor(abs / 100);
  const rest = abs % 100;
  const grouped = inrFormatter.format(rupees).replace(/\.00$/, "");
  const body = `₹${grouped}.${String(rest).padStart(2, "0")}`;
  return paise < 0 ? `-${body}` : body;
}

/** Paise as a plain rupee string for a form input: 76700 -> "767.00", null -> "". */
export function paiseToInput(paise: Paise | null): string {
  if (paise === null) return "";
  if (!Number.isSafeInteger(paise)) {
    throw new ValidationError(`Paise must be an integer, got ${paise}`);
  }
  const abs = Math.abs(paise);
  const body = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return paise < 0 ? `-${body}` : body;
}
