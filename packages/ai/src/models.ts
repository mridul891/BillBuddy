/**
 * Model names and prices live here only (packages/ai/CLAUDE.md).
 * Cheap model first; one escalation to the strong model (PRD AI layer).
 */

/**
 * Rupees per US dollar used to turn API prices into paise. An estimate for cost tracking and the
 * spend cap, not accounting: update it when the rate moves noticeably.
 */
export const USD_TO_INR = 88;

type Price = { inputUsdPerMTok: number; outputUsdPerMTok: number };

/** Anthropic list prices per million tokens (USD). */
export const PRICES: Record<string, Price> = {
  "claude-haiku-5-5": { inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.5 },
  "claude-opus-5-5": { inputUsdPerMTok: 4, outputUsdPerMTok: 20 },
  // Possible refusal-fallback models for the strong tier (server-side fallbacks: "default").
  "claude-opus-5": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "claude-opus-4-8": { inputUsdPerMTok: 5, outputUsdPerMTok: 25 },
  "claude-sonnet-5-5": { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
};

export const MODELS = {
  cheap: { id: "claude-haiku-5-5", effort: "medium" },
  strong: { id: "claude-opus-5-5", effort: "medium" },
} as const;
export type ModelTier = keyof typeof MODELS;

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

/** Cache writes cost 1.25x input, cache reads 0.1x (5-minute cache). */
const CACHE_WRITE_FACTOR = 1.25;
const CACHE_READ_FACTOR = 0.1;

/**
 * Cost of one call in millipaise (1/1000 paise, D15), rounded once at the end.
 * 1 USD = USD_TO_INR rupees = USD_TO_INR * 100 paise = USD_TO_INR * 100_000 millipaise.
 * Unknown models are priced as the strong model, so cost is never under-counted.
 */
export function costMillipaise(model: string, usage: TokenUsage): number {
  const p = PRICES[model] ?? PRICES[MODELS.strong.id]!;
  const inputEquivalent =
    usage.inputTokens +
    usage.cacheWriteTokens * CACHE_WRITE_FACTOR +
    usage.cacheReadTokens * CACHE_READ_FACTOR;
  const usd = (inputEquivalent * p.inputUsdPerMTok + usage.outputTokens * p.outputUsdPerMTok) / 1e6;
  return Math.round(usd * USD_TO_INR * 100_000);
}
