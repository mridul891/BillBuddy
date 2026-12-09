---
name: eval
description: Run the extraction eval and compare against the last recorded results. Use after any prompt, model or extraction change.
argument-hint: "[optional: prompt version or model to compare]"
allowed-tools: Bash(python evals/run_eval.py *), Read, Grep
---

Run the extraction evals. Extra arguments: $ARGUMENTS

1. Run `python evals/run_eval.py $ARGUMENTS` and capture the output.
2. Compare with the last table in `evals/RESULTS.md` (create the file if missing).
3. Report in a short table: field accuracy per field, line-item F1, review rate, cost per bill, p50/p95 latency, with the change vs last run.
4. List the 5 worst failures: bill id, field, expected vs got, and a one-line guess at the cause (prompt, image quality, schema, validation).
5. Append the new results table with today's date, model and prompt version to `evals/RESULTS.md`.

Never edit files in `evals/labeled/` to make a score go up. Labels are ground truth.
