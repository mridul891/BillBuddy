import {
  aiErrorCode,
  EXTRACT_PROMPT,
  isRetryableAiError,
  MODELS,
  type BillFile,
  type ExtractionAttempt,
  type ModelTier,
} from "@billbuddy/ai";
import {
  billExtractionSchema,
  decideStatus,
  normalizeExtraction,
  shouldEscalate,
  validateBill,
  type AllowedMime,
  type BillExtraction,
  type NormalizedBill,
  type ValidationIssue,
} from "@billbuddy/core";
import { billItems, bills, extractionRuns, files, workspaces } from "@billbuddy/db";
import { payloadSchemas, QUEUES, type Payload } from "@billbuddy/queue";
import type { Job } from "bullmq";
import { and, desc, eq, gte, isNull, ne, sql } from "drizzle-orm";
import type { Deps } from "../deps";
import { logger } from "../logger";
import { prepareBillFile } from "../prepare-file";
import { PermanentJobError, tracked } from "../tracking";
import { failBill } from "./fail-bill";

type ExtractBillJob = Payload<typeof QUEUES.extractBill>;

/** YYYY-MM-DD in India, and the instant that day started there (for the daily spend cap). */
export function indiaDay(now: Date) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
  return { today, start: new Date(`${today}T00:00:00+05:30`) };
}

/** extraction_runs.raw_output: which tier ran and its parsed answer (re-used on a job retry). */
type RawOutput = { tier: ModelTier; output: BillExtraction | null };

type Reading = { tier: ModelTier; model: string; bill: NormalizedBill; issues: ValidationIssue[] };

/**
 * Read the bill with the cheap model, check it in code, and escalate once to the strong model if
 * the cheap one was unsure or its numbers don't add up (PRD AI layer). Then save the fields and
 * items and set the bill `ready` or `needs_review`.
 *
 * - Every LLM call writes an extraction_runs row, success or failure, with tokens and cost.
 * - Idempotent: a bill that left `processing` is skipped, and a retry re-uses a successful call
 *   already logged for this bill and prompt version instead of paying for it again.
 * - Daily spend cap per workspace: over it, the bill waits in review instead of calling the LLM.
 * - Network/rate-limit/server errors throw and the job retries (3 attempts). After the last one
 *   the bill is `failed` with a short reason; the file is never deleted.
 * - Logs ids, tokens, costs and durations only.
 */
export function createExtractBill(deps: Deps) {
  const { db, storage } = deps;
  const now = deps.now ?? (() => new Date());

  async function spentTodayMillipaise(workspaceId: string, start: Date) {
    const [row] = await db
      .select({ total: sql<string>`coalesce(sum(${extractionRuns.costMillipaise}), 0)` })
      .from(extractionRuns)
      .where(and(eq(extractionRuns.workspaceId, workspaceId), gte(extractionRuns.createdAt, start)));
    return Number(row?.total ?? 0);
  }

  /** A successful answer already logged for this bill, tier and prompt version (from an earlier attempt). */
  async function previousAnswer(billId: string, tier: ModelTier): Promise<BillExtraction | null> {
    const rows = await db
      .select({ raw: extractionRuns.rawOutput, model: extractionRuns.model })
      .from(extractionRuns)
      .where(
        and(
          eq(extractionRuns.billId, billId),
          eq(extractionRuns.promptVersion, EXTRACT_PROMPT.version),
          isNull(extractionRuns.error),
          sql`${extractionRuns.rawOutput}->>'tier' = ${tier}`,
        ),
      )
      .orderBy(desc(extractionRuns.createdAt))
      .limit(1);
    const raw = rows[0]?.raw as RawOutput | undefined;
    const parsed = billExtractionSchema.safeParse(raw?.output);
    return parsed.success ? parsed.data : null;
  }

  async function logRun(
    workspaceId: string,
    billId: string,
    tier: ModelTier,
    attempt: ExtractionAttempt | null,
    error: string | null,
    requestedModel: string,
  ) {
    const raw: RawOutput = { tier, output: attempt?.ok ? attempt.data : null };
    await db.insert(extractionRuns).values({
      workspaceId,
      billId,
      model: attempt?.model ?? requestedModel,
      promptVersion: EXTRACT_PROMPT.version,
      inputTokens: attempt?.usage.inputTokens ?? null,
      outputTokens: attempt?.usage.outputTokens ?? null,
      costMillipaise: attempt?.costMillipaise ?? 0,
      latencyMs: attempt?.latencyMs ?? null,
      rawOutput: raw,
      error: error ?? (attempt && !attempt.ok ? attempt.error : null),
    });
  }

  async function run(job: Job<ExtractBillJob>) {
    const { workspaceId, billId } = payloadSchemas[QUEUES.extractBill].parse(job.data);
    const [row] = await db
      .select({
        status: bills.status,
        fileStatus: files.status,
        r2Key: files.r2Key,
        mime: files.mime,
        stateCode: workspaces.stateCode,
        budgetPaise: workspaces.dailyLlmBudgetPaise,
      })
      .from(bills)
      .innerJoin(files, eq(files.id, bills.fileId))
      .innerJoin(workspaces, eq(workspaces.id, bills.workspaceId))
      .where(and(eq(bills.id, billId), eq(bills.workspaceId, workspaceId)));
    if (!row) throw new PermanentJobError("Bill not found");
    if (row.status !== "processing") return { status: row.status, skipped: true };
    if (row.fileStatus !== "verified") throw new PermanentJobError("File isn't verified");

    const { today, start } = indiaDay(now());
    const budget = row.budgetPaise * 1000;
    const overBudget = async () => (await spentTodayMillipaise(workspaceId, start)) >= budget;

    let file: BillFile | null = null;
    const loadFile = async (): Promise<BillFile> => {
      if (file) return file;
      const bytes = await storage.getBytes(row.r2Key); // storage errors throw and retry
      try {
        file = await prepareBillFile(bytes, row.mime as AllowedMime);
      } catch {
        // Verified magic bytes but the image won't decode (truncated, corrupt): retrying won't help.
        throw new PermanentJobError("Couldn't open this image");
      }
      return file;
    };

    /** One tier: re-use a logged answer, or call the model and log the run. */
    const read = async (tier: ModelTier): Promise<Reading | null> => {
      const requested = MODELS[tier].id;
      let data = await previousAnswer(billId, tier);
      let model: string = requested;
      if (!data) {
        const billFile = await loadFile();
        let attempt: ExtractionAttempt;
        try {
          attempt = await deps.extractBill(billFile, tier);
        } catch (err) {
          await logRun(workspaceId, billId, tier, null, aiErrorCode(err), requested);
          if (isRetryableAiError(err)) throw err;
          throw new PermanentJobError("The extraction service rejected this bill");
        }
        await logRun(workspaceId, billId, tier, attempt, null, requested);
        logger.info(
          {
            jobId: job.id,
            billId,
            tier,
            model: attempt.model,
            ok: attempt.ok,
            inputTokens: attempt.usage.inputTokens,
            outputTokens: attempt.usage.outputTokens,
            costMillipaise: attempt.costMillipaise,
            ms: attempt.latencyMs,
          },
          "extraction call",
        );
        if (!attempt.ok) return null;
        data = attempt.data;
        model = attempt.model;
      }
      const { bill, issues } = normalizeExtraction(data);
      issues.push(...validateBill(bill, { workspaceStateCode: row.stateCode, today }));
      issues.push(...(await duplicateIssues(bill)));
      return { tier, model, bill, issues };
    };

    const duplicateIssues = async (bill: NormalizedBill): Promise<ValidationIssue[]> => {
      if (!bill.vendorGstin || !bill.invoiceNo) return [];
      const [dup] = await db
        .select({ id: bills.id })
        .from(bills)
        .where(
          and(
            eq(bills.workspaceId, workspaceId),
            eq(bills.vendorGstin, bill.vendorGstin),
            eq(bills.invoiceNo, bill.invoiceNo),
            ne(bills.id, billId),
          ),
        )
        .limit(1);
      return dup
        ? [{ code: "DUPLICATE_INVOICE", message: "Same seller GSTIN and invoice number as another bill" }]
        : [];
    };

    if (await overBudget()) {
      await finish(workspaceId, billId, null, [
        { code: "SPEND_CAP_REACHED", message: "Today's AI budget for this workspace is used up" },
      ]);
      return { status: "needs_review", spendCap: true };
    }

    const cheap = await read("cheap");
    let final = cheap;
    let escalated = false;
    if (!cheap || shouldEscalate(cheap.bill, cheap.issues)) {
      if (await overBudget()) {
        // Keep the cheap reading (if any) and let a person check it.
        cheap?.issues.push({ code: "SPEND_CAP_REACHED", message: "Not re-checked: today's AI budget is used up" });
      } else {
        escalated = true;
        const strong = await read("strong");
        final = strong ?? cheap;
      }
    }

    if (!final) {
      await finish(workspaceId, billId, null, [
        { code: "EXTRACTION_FAILED", message: "Couldn't read this bill. Fill it in by hand." },
      ]);
      return { status: "needs_review", escalated, model: null };
    }
    const status = await finish(workspaceId, billId, final.bill, final.issues);
    return { status, escalated, model: final.model, issues: final.issues.length };
  }

  /** Save the reading and the verdict in one transaction, only while the bill is still processing. */
  async function finish(
    workspaceId: string,
    billId: string,
    bill: NormalizedBill | null,
    issues: ValidationIssue[],
  ) {
    const status = bill ? decideStatus(bill, issues) : "needs_review";
    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(bills)
        .set({
          status,
          validationErrors: issues,
          ...(bill && {
            vendorName: bill.vendorName,
            // Columns are sized for valid values; a misread longer value is dropped and its issue kept.
            vendorGstin: bill.vendorGstin && bill.vendorGstin.length <= 15 ? bill.vendorGstin : null,
            invoiceNo: bill.invoiceNo,
            invoiceDate: bill.invoiceDate,
            subtotal: bill.subtotal,
            cgst: bill.cgst,
            sgst: bill.sgst,
            igst: bill.igst,
            total: bill.total,
            category: bill.category,
            confidence: bill.confidence,
          }),
        })
        .where(
          and(eq(bills.id, billId), eq(bills.workspaceId, workspaceId), eq(bills.status, "processing")),
        )
        .returning({ id: bills.id });
      if (!updated || !bill) return;
      await tx.delete(billItems).where(eq(billItems.billId, billId));
      if (bill.items.length > 0) {
        await tx.insert(billItems).values(
          bill.items.map((it) => ({
            workspaceId,
            billId,
            lineNo: it.lineNo,
            description: it.description,
            hsn: it.hsn ? it.hsn.replace(/\W/g, "").slice(0, 8) || null : null,
            qty: it.qty,
            rate: it.rate,
            gstRateBp: it.gstRateBp,
            amount: it.amount,
          })),
        );
      }
    });
    return status;
  }

  return tracked<ExtractBillJob, Record<string, unknown>>(deps, run, (job, reason) =>
    failBill(deps, job.data.workspaceId, job.data.billId, reason),
  );
}
