---
name: progress
description: Daily status - what is done, what is left this week, what to build next, and a LinkedIn-ready update.
disable-model-invocation: true
allowed-tools: Read, Grep, Bash(git log *)
---

1. Read the checklist in docs/PRD.md and `git log --since="1 day ago" --oneline`.
2. Today's date decides the current week (Week 1: Dec 9-15, Week 2: Dec 16-22, Week 3: Dec 23-29, 2026).
3. Report:
   - Done yesterday (from commits)
   - Left this week, and whether it is on track (days left vs items left)
   - The single next task to start, with its feature ID
   - What to cut if behind (P2 first, then P1 items that are not evals or real users)
4. Draft a 3-4 line build-in-public post for LinkedIn about yesterday's progress: one concrete thing built, one thing learned, no hype words.
