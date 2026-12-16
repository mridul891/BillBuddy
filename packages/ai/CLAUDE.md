# packages/ai (LLM calls)

- Package name: `@billbuddy/ai`. Calls Claude through the official Anthropic SDK (`@anthropic-ai/sdk`), structured outputs via `zodOutputFormat` (D40). Not the Vercel AI SDK.
- Prompts: `prompts/extract.v1.ts`, `extract.v2.ts`, ... Each exports `{ version, system, user }`. A version used in an eval run is listed in `prompts/.locked` and must not change; create the next version instead.
- `createExtractor()` returns `extractBill(file, tier)` -> `ExtractionAttempt` (`ok` + data, or a refusal / max_tokens / invalid_output; meta: model, promptVersion, usage, costMillipaise, latencyMs). API errors throw; `isRetryableAiError()` / `aiErrorCode()` classify them. The worker persists every attempt.
- Images arrive already as JPEG/PNG (the worker converts HEIC and resizes to 1600 px); PDFs go as document blocks.
- Model ids and per-token prices live in `models.ts` only (`cheap` = Haiku 5.5, `strong` = Opus 5.5 with server-side fallbacks). Cost is in millipaise (1/1000 paise) at a fixed `USD_TO_INR`.
- Escalation rule (decided in the worker with core's `shouldEscalate`): cheap model first; one call on the strong model if a key field's confidence < 0.7 or validation fails.
- Agent tools (`agent/tools.ts`): `get_schema`, `run_sql`. SQL is checked by a parser for SELECT-only on allowed views before running.
