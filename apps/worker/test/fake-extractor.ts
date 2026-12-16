import type { BillFile, ExtractBill, ExtractionAttempt, ModelTier } from "@billbuddy/ai";
import { EXTRACT_PROMPT, MODELS } from "@billbuddy/ai";
import type { BillExtraction } from "@billbuddy/core";

/** What the fake "model" does on one call: answer, refuse, or throw (an API error). */
export type FakeReply = BillExtraction | "refusal" | Error;

/** Cost each fake call reports, so the spend cap can be tested with round numbers. */
export const FAKE_COST = { cheap: 300, strong: 12_000 } as const;

/**
 * Stands in for the Anthropic call in tests: no network, no cost. Replies are scripted per tier
 * and consumed in order; the last one repeats. Records every call.
 */
export function fakeExtractor() {
  const script: Record<ModelTier, FakeReply[]> = { cheap: [], strong: [] };
  const calls: { tier: ModelTier; file: BillFile }[] = [];

  const extractBill: ExtractBill = async (file, tier) => {
    calls.push({ tier, file });
    const queue = script[tier];
    const reply = queue.length > 1 ? queue.shift()! : queue[0];
    if (!reply) throw new Error(`fake extractor: no reply scripted for ${tier}`);
    if (reply instanceof Error) throw reply;
    const meta = {
      model: MODELS[tier].id,
      promptVersion: EXTRACT_PROMPT.version,
      latencyMs: 5,
      usage: { inputTokens: 1500, outputTokens: 400, cacheReadTokens: 0, cacheWriteTokens: 0 },
      costMillipaise: FAKE_COST[tier],
      stopReason: reply === "refusal" ? "refusal" : "end_turn",
    };
    const attempt: ExtractionAttempt =
      reply === "refusal" ? { ...meta, ok: false, error: "refusal" } : { ...meta, ok: true, data: reply };
    return attempt;
  };

  return {
    extractBill,
    calls,
    /** Script the replies for a tier (replaces earlier ones). */
    reply(tier: ModelTier, ...replies: FakeReply[]) {
      script[tier] = replies;
    },
    reset() {
      script.cheap = [];
      script.strong = [];
      calls.length = 0;
    },
  };
}
