import { describe, expect, it } from "vitest";
import { costMillipaise, MODELS, PRICES, USD_TO_INR } from "./models";

const usage = (
  inputTokens: number,
  outputTokens: number,
  cacheReadTokens = 0,
  cacheWriteTokens = 0,
) => ({
  inputTokens,
  outputTokens,
  cacheReadTokens,
  cacheWriteTokens,
});

describe("costMillipaise", () => {
  it("prices a typical cheap call in millipaise", () => {
    // 3,000 in + 800 out on Haiku: (3000*0.10 + 800*0.50)/1e6 = $0.0007 -> 0.0007*88 Rs = 6.16 paise
    expect(costMillipaise("claude-haiku-5-5", usage(3_000, 800))).toBe(6_160);
  });

  it("prices the strong model 40x higher per token", () => {
    // (3000*4 + 800*20)/1e6 = $0.028 -> 2.464 Rs = 246.4 paise
    expect(costMillipaise("claude-opus-5-5", usage(3_000, 800))).toBe(246_400);
  });

  it("counts cache reads at 0.1x and writes at 1.25x input", () => {
    const plain = costMillipaise("claude-opus-5-5", usage(1_000, 0));
    expect(costMillipaise("claude-opus-5-5", usage(0, 0, 1_000))).toBe(plain / 10);
    expect(costMillipaise("claude-opus-5-5", usage(0, 0, 0, 1_000))).toBe(plain * 1.25);
  });

  it("prices an unknown model as the strong model", () => {
    expect(costMillipaise("claude-future-9", usage(1_000, 1_000))).toBe(
      costMillipaise(MODELS.strong.id, usage(1_000, 1_000)),
    );
  });

  it("is an integer even for one token", () => {
    expect(Number.isInteger(costMillipaise("claude-haiku-5-5", usage(1, 1)))).toBe(true);
  });

  it("has a price for both tiers", () => {
    expect(PRICES[MODELS.cheap.id]).toBeDefined();
    expect(PRICES[MODELS.strong.id]).toBeDefined();
    expect(USD_TO_INR).toBeGreaterThan(0);
  });
});
