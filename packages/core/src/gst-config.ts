/**
 * GST reference data in one place (packages/core/CLAUDE.md: never hardcode rates or state codes elsewhere).
 * Rates change by notification; update here and the tests that pin them.
 */

/** GST state codes: the first two digits of a GSTIN. 97 = Other Territory, 99 = Centre Jurisdiction. */
export const GST_STATE_CODES: Readonly<Record<string, string>> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "25": "Daman and Diu",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "28": "Andhra Pradesh (before 2014)",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
  "99": "Centre Jurisdiction",
};

/**
 * GST rates seen on bills, in basis points (1800 = 18%). Includes the pre-September-2025 slabs
 * (12%, 28%) because bills up to 18 months old are accepted, and the 40% slab added then.
 * A rate outside this list usually means the model misread it ("1.8" for "18").
 */
export const GST_RATES_BP: readonly number[] = [
  0, 10, 25, 150, 300, 500, 600, 750, 1200, 1800, 2800, 4000,
];

/** Items + tax may differ from the printed total by up to Rs 1 (bills round). */
export const TOTAL_TOLERANCE_PAISE = 100;

/** CGST and SGST are each half the tax; per-line rounding can leave them 1 paisa apart. */
export const CGST_SGST_TOLERANCE_PAISE = 1;

/** Input tax credit can't be claimed on very old bills; anything older goes to review. */
export const MAX_BILL_AGE_MONTHS = 18;

/** Confidence below this on a key field triggers escalation, then review. */
export const MIN_KEY_FIELD_CONFIDENCE = 0.7;

export const BILL_CATEGORIES = [
  "office_supplies",
  "software",
  "equipment",
  "inventory",
  "travel",
  "fuel",
  "food",
  "rent",
  "utilities",
  "telecom",
  "professional_services",
  "repairs",
  "other",
] as const;
export type BillCategory = (typeof BILL_CATEGORIES)[number];
