---
name: commit
description: Check, then create a conventional commit for the current changes.
disable-model-invocation: true
allowed-tools: Bash(git status *), Bash(git status), Bash(git diff *), Bash(git diff), Bash(git add *), Bash(git commit *), Bash(bun run lint), Bash(bun run typecheck), Bash(bun run test)
---

1. Run `git status` and `git diff`. If the changes mix unrelated work, propose splitting into separate commits and ask which to do first.
2. Run `bun run lint && bun run typecheck && bun run test`. If anything fails, stop and report it; do not commit.
3. Check the diff for secrets, `.env` files, real bill images or personal data. Stop if you find any.
4. Commit with a conventional message: `type(scope): summary` where type is feat, fix, refactor, test, chore, docs or perf and scope is web, worker, core, ai, db, ui, evals or repo. Add a short body explaining why, if the reason is not obvious.
5. Do not push.
