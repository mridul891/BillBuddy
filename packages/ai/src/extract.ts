import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { billExtractionSchema, type BillExtraction } from "@billbuddy/core";
import { extractV1 } from "../prompts/extract.v1";
import { costMillipaise, MODELS, type ModelTier, type TokenUsage } from "./models";

/** The current prompt. Bump to a new version file, never edit a used one. */
export const EXTRACT_PROMPT = extractV1;

/** A bill ready to send: images already converted and resized by the worker; PDFs as-is. */
export type BillFile =
  | { kind: "image"; mediaType: "image/jpeg" | "image/png" | "image/webp"; base64: string }
  | { kind: "pdf"; base64: string };

type AttemptMeta = {
  /** The model that actually served the call (can differ from the requested one after a fallback). */
  model: string;
  promptVersion: string;
  latencyMs: number;
  usage: TokenUsage;
  costMillipaise: number;
  stopReason: string | null;
};

/**
 * One call's outcome. `ok: false` covers answers that came back but can't be used (refusal,
 * truncated, didn't match the schema); they still cost money and are logged. Network and API
 * errors are thrown instead, so the job can retry them.
 */
export type ExtractionAttempt = AttemptMeta &
  (
    | { ok: true; data: BillExtraction }
    | { ok: false; error: "refusal" | "max_tokens" | "invalid_output" }
  );

export type ExtractBill = (file: BillFile, tier: ModelTier) => Promise<ExtractionAttempt>;

type UsageLike = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};
type IterationLike = UsageLike & { model?: string | null };

const toUsage = (u: UsageLike): TokenUsage => ({
  inputTokens: u.input_tokens,
  outputTokens: u.output_tokens,
  cacheReadTokens: u.cache_read_input_tokens ?? 0,
  cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
});

/**
 * Cost of a response. When a refusal fallback ran, `usage.iterations` lists each model's share,
 * and each is priced at its own model's rate.
 */
function priceResponse(model: string, usage: UsageLike & { iterations?: IterationLike[] | null }) {
  const iterations = usage.iterations ?? [];
  if (iterations.length > 0) {
    return iterations.reduce((sum, it) => sum + costMillipaise(it.model ?? model, toUsage(it)), 0);
  }
  return costMillipaise(model, toUsage(usage));
}

function fileBlock(file: BillFile) {
  return file.kind === "pdf"
    ? ({
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: file.base64 },
      } as const)
    : ({
        type: "image",
        source: { type: "base64", media_type: file.mediaType, data: file.base64 },
      } as const);
}

/**
 * Build the extractor. One structured-output call per bill: the response is parsed and validated
 * against the Zod schema by the SDK. The strong tier also opts into server-side refusal fallbacks,
 * so a safety decline on a harmless bill is retried on another model inside the same call.
 * The client is injected so tests never hit the API.
 */
export function createExtractor(client: Anthropic = new Anthropic()): ExtractBill {
  return async (file, tier) => {
    const { id, effort } = MODELS[tier];
    const started = Date.now();
    const request = {
      model: id,
      max_tokens: 16_000,
      system: EXTRACT_PROMPT.system,
      messages: [
        {
          role: "user" as const,
          content: [fileBlock(file), { type: "text" as const, text: EXTRACT_PROMPT.user }],
        },
      ],
    };

    const response =
      tier === "strong"
        ? await client.beta.messages.parse({
            ...request,
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            output_config: { effort, format: betaZodOutputFormat(billExtractionSchema) },
          })
        : await client.messages.parse({
            ...request,
            output_config: { effort, format: zodOutputFormat(billExtractionSchema) },
          });

    const meta: AttemptMeta = {
      model: response.model,
      promptVersion: EXTRACT_PROMPT.version,
      latencyMs: Date.now() - started,
      usage: toUsage(response.usage),
      costMillipaise: priceResponse(response.model, response.usage),
      stopReason: response.stop_reason,
    };
    if (response.stop_reason === "refusal") return { ...meta, ok: false, error: "refusal" };
    if (response.stop_reason === "max_tokens") return { ...meta, ok: false, error: "max_tokens" };
    const parsed = billExtractionSchema.safeParse(response.parsed_output);
    if (!parsed.success) return { ...meta, ok: false, error: "invalid_output" };
    return { ...meta, ok: true, data: parsed.data };
  };
}

/**
 * Whether retrying the job later might succeed: network trouble, rate limits, overload and server
 * errors. Bad requests and auth problems won't fix themselves.
 */
export function isRetryableAiError(err: unknown): boolean {
  if (err instanceof Anthropic.APIConnectionError) return true;
  if (err instanceof Anthropic.APIError) {
    const s = err.status;
    return s === undefined || s === 408 || s === 409 || s === 429 || s >= 500;
  }
  return false;
}

/** A short, content-free code for extraction_runs.error and logs. */
export function aiErrorCode(err: unknown): string {
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (err instanceof Anthropic.APIConnectionError) return "connection_error";
  if (err instanceof Anthropic.AuthenticationError) return "auth_error";
  if (err instanceof Anthropic.RateLimitError) return "rate_limited";
  if (err instanceof Anthropic.APIError) return `api_error_${err.status ?? "unknown"}`;
  return err instanceof Error ? err.name : "unknown_error";
}
