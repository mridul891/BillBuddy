# packages/ai (LLM calls)

- Package name: `@billbuddy/ai`. Uses the Vercel AI SDK.
- Prompts: `prompts/extract.v1.ts`, `extract.v2.ts`, ... Each exports `{ version, system, user }`. A version used in an eval run is listed in `prompts/.locked` and must not change; create the next version instead.
- `extractBill()` returns `{ data, confidence, usage, model, promptVersion, latencyMs }`; the caller persists it.
- Model names and per-token prices live in `models.ts` only. Cost is computed in millipaise (1/1000 paise) from token usage.
- Escalation rule: cheap model first; one retry on the strong model if any key field confidence < 0.7 or validation fails.
- Agent tools (`agent/tools.ts`): `get_schema`, `run_sql`. SQL is checked by a parser for SELECT-only on allowed views before running.
