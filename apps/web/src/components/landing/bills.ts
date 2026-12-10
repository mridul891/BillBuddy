import { formatPaise } from "@billbuddy/core";

// Sample bills for the landing-page demo. Amounts are integer paise and add up exactly,
// so the demo shows the same maths the real checks run. GSTINs are masked on purpose:
// a full, valid-looking GSTIN could belong to a real business.

export type DemoBill = {
  vendor: string;
  gstin: string;
  invoice: string;
  date: string;
  taxable: number;
  taxes: { label: string; amount: number }[];
  total: number;
  checks: string[];
};

export const DEMO_BILLS: DemoBill[] = [
  {
    vendor: "Sharma Electricals",
    gstin: "27AAPF••••K1Z5",
    invoice: "SE/2412/0381",
    date: "4 Dec 2026",
    taxable: 900_000,
    taxes: [
      { label: "CGST 9%", amount: 81_000 },
      { label: "SGST 9%", amount: 81_000 },
    ],
    total: 1_062_000,
    checks: ["GSTIN check digit", "CGST equals SGST", "Total within ₹1"],
  },
  {
    vendor: "Kaveri Print House",
    gstin: "29AAKC••••M1ZQ",
    invoice: "KPH-7716",
    date: "6 Dec 2026",
    taxable: 425_000,
    taxes: [{ label: "IGST 18%", amount: 76_500 }],
    total: 501_500,
    checks: ["GSTIN check digit", "IGST for out-of-state", "Total within ₹1"],
  },
];

export const money = formatPaise;
