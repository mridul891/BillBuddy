import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { aiErrorCode, createExtractor, EXTRACT_PROMPT, isRetryableAiError } from "./extract";
import { costMillipaise } from "./models";

const data = {
  vendorName: "Sharma Stationers",
  vendorGstin: "27ABCDE1234F1Z0",
  invoiceNo: "INV-104",
  invoiceDate: "2026-12-03",
  items: [],
  subtotal: "650.00",
  cgst: "58.50",
  sgst: "58.50",
  igst: null,
  total: "767.00",
  category: "office_supplies",
  confidence: {
    vendorName: 0.9,
    vendorGstin: 0.9,
    invoiceNo: 0.9,
    invoiceDate: 0.9,
    total: 0.9,
    taxes: 0.9,
  },
};

const usage = {
  input_tokens: 3_000,
  output_tokens: 800,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
};

/** The request fields these tests look at. */
type Req = {
  model: string;
  system: string;
  betas?: string[];
  fallbacks?: unknown;
  output_config: { effort: string; format: unknown };
  messages: { content: { type: string }[] }[];
};

/** A stand-in for the SDK client: records requests, returns canned responses. No network. */
function stubClient(response: Record<string, unknown>) {
  const parse = vi.fn(async (_req: Req) => ({
    model: "claude-haiku-5-5",
    stop_reason: "end_turn",
    usage,
    parsed_output: data,
    ...response,
  }));
  const betaParse = vi.fn(async (_req: Req) => ({
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    usage,
    parsed_output: data,
    ...response,
  }));
  const client = {
    messages: { parse },
    beta: { messages: { parse: betaParse } },
  } as unknown as Anthropic;
  return { client, parse, betaParse };
}

const pdf = { kind: "pdf" as const, base64: "JVBERi0=" };
const jpg = { kind: "image" as const, mediaType: "image/jpeg" as const, base64: "/9j/" };

describe("createExtractor", () => {
  it("cheap tier: Haiku, file before the text, structured output, cost logged", async () => {
    const { client, parse, betaParse } = stubClient({});
    const result = await createExtractor(client)(pdf, "cheap");

    expect(betaParse).not.toHaveBeenCalled();
    const req = parse.mock.calls[0]![0] as Req;
    expect(req.model).toBe("claude-haiku-5-5");
    expect(req.system).toBe(EXTRACT_PROMPT.system);
    expect(req.messages[0]!.content[0]).toEqual({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: "JVBERi0=" },
    });
    expect(req.messages[0]!.content[1]).toEqual({ type: "text", text: EXTRACT_PROMPT.user });
    expect(req.output_config.effort).toBe("medium");
    expect(req.output_config.format).toBeDefined();
    expect(req).not.toHaveProperty("thinking");

    expect(result).toMatchObject({
      ok: true,
      model: "claude-haiku-5-5",
      promptVersion: "extract.v1",
      usage: { inputTokens: 3_000, outputTokens: 800 },
      costMillipaise: 6_160,
      data: { vendorName: "Sharma Stationers" },
    });
  });

  it("strong tier: Opus with server-side refusal fallbacks", async () => {
    const { client, parse, betaParse } = stubClient({});
    await createExtractor(client)(jpg, "strong");
    expect(parse).not.toHaveBeenCalled();
    const req = betaParse.mock.calls[0]![0] as Req;
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect(req.fallbacks).toBe("default");
    expect(req.messages[0]!.content[0]!.type).toBe("image");
  });

  it("prices each model's share when a fallback ran", async () => {
    const iterations = [
      { type: "message", model: "claude-opus-5-5", input_tokens: 3_000, output_tokens: 10 },
      {
        type: "fallback_message",
        model: "claude-opus-4-8",
        input_tokens: 3_000,
        output_tokens: 800,
      },
    ];
    const { client } = stubClient({ model: "claude-opus-4-8", usage: { ...usage, iterations } });
    const result = await createExtractor(client)(jpg, "strong");
    const zero = { cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(result.costMillipaise).toBe(
      costMillipaise("claude-opus-5-5", { inputTokens: 3_000, outputTokens: 10, ...zero }) +
        costMillipaise("claude-opus-4-8", { inputTokens: 3_000, outputTokens: 800, ...zero }),
    );
    expect(result.model).toBe("claude-opus-4-8");
  });

  it.each([
    [{ stop_reason: "refusal", parsed_output: null }, "refusal"],
    [{ stop_reason: "max_tokens", parsed_output: null }, "max_tokens"],
    [{ parsed_output: null }, "invalid_output"],
    [{ parsed_output: { ...data, category: "snacks" } }, "invalid_output"],
  ])("unusable answer %j -> %s, still costed", async (response, error) => {
    const { client } = stubClient(response);
    const result = await createExtractor(client)(jpg, "cheap");
    expect(result).toMatchObject({ ok: false, error });
    expect(result.costMillipaise).toBeGreaterThan(0);
  });
});

describe("error classification", () => {
  const h = new Headers();
  it.each([
    [new Anthropic.RateLimitError(429, undefined, "slow down", h), true, "rate_limited"],
    [new Anthropic.InternalServerError(500, undefined, "oops", h), true, "api_error_500"],
    [new Anthropic.APIError(529, undefined, "overloaded", h), true, "api_error_529"],
    [new Anthropic.APIConnectionError({ message: "reset" }), true, "connection_error"],
    [new Anthropic.APIConnectionTimeoutError(), true, "timeout"],
    [new Anthropic.BadRequestError(400, undefined, "bad", h), false, "api_error_400"],
    [new Anthropic.AuthenticationError(401, undefined, "no key", h), false, "auth_error"],
    [new TypeError("x"), false, "TypeError"],
  ])("%s -> retryable %s, code %s", (err, retryable, code) => {
    expect(isRetryableAiError(err)).toBe(retryable);
    expect(aiErrorCode(err)).toBe(code);
  });
});
