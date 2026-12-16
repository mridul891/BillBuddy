import type { BillExtraction } from "../extraction";

/** A realistic intra-state (Maharashtra) bill as the model would return it. Amounts add up exactly. */
export const sampleExtraction = (over: Partial<BillExtraction> = {}): BillExtraction => ({
  vendorName: "Sharma Stationers",
  vendorGstin: "27ABCDE1234F1Z0",
  invoiceNo: "INV-104",
  invoiceDate: "2026-12-03",
  items: [
    {
      description: "A4 paper ream",
      hsn: "4802",
      quantity: "2",
      rate: "250.00",
      gstRatePercent: "18",
      amount: "500.00",
    },
    {
      description: "Stapler",
      hsn: "8472",
      quantity: "1",
      rate: "150",
      gstRatePercent: "18",
      amount: "150.00",
    },
  ],
  subtotal: "650.00",
  cgst: "58.50",
  sgst: "58.50",
  igst: null,
  total: "767.00",
  category: "office_supplies",
  confidence: {
    vendorName: 0.98,
    vendorGstin: 0.95,
    invoiceNo: 0.9,
    invoiceDate: 0.97,
    total: 0.99,
    taxes: 0.95,
  },
  ...over,
});
