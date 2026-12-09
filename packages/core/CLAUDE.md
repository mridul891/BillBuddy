# packages/core (pure domain logic)

- Package name: `@billbuddy/core`. No I/O: no DB, no fetch, no Next.js, no env access.
- Contains: Zod schemas (bill extraction, API bodies), GST validation (GSTIN checksum, tax split, totals), money utils (paise), bank matching scoring, category list, typed errors.
- Money: integer paise only. `toPaise("1,234.50")`, `formatPaise(123450)`.
- Every exported function has Vitest tests in `*.test.ts` next to it. Use the gst-tester agent for tax and matching logic.
- GST rates and state codes live in one config file; never hardcode them elsewhere.
