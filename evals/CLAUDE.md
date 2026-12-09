# evals (Python)

- `labeled/*.json`: ground truth per bill, same shape as the extraction schema. Never edit labels to improve scores.
- `labeled/raw/`: original bill images. Personal data; not committed (gitignored), not read by Claude.
- `run_eval.py`: reads extraction results from the DB (or a JSON export), compares with labels, prints a table. Use pandas; normalize dates to ISO, amounts to paise, GSTIN uppercase before comparing.
- `agent_questions.json`: 20 questions with expected SQL results for the ask-your-books agent.
- `RESULTS.md`: append-only history of eval runs.
