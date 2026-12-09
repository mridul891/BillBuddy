---
name: feature
description: Plan and build one PRD feature (F1-F14) end to end in small, reviewable steps.
argument-hint: "[feature-id e.g. F3]"
disable-model-invocation: true
---

Build feature $ARGUMENTS from docs/PRD.md.

1. Read the feature row, its acceptance criteria, and the related sections (data model, API, AI layer) in docs/PRD.md. Read the CLAUDE.md of every package you will touch.
2. Write a short plan:
   - files to create or change, grouped by package
   - DB changes (if any)
   - pure logic that belongs in `packages/core` and its test cases
   - how each acceptance criterion will be checked
   Then STOP and wait for my OK. Do not write code before I approve.
3. After approval, build in this order: schema/migration -> core logic with tests -> worker/API -> UI. After each step run `bun run typecheck` and the relevant tests, and fix failures before moving on.
4. When done: run `bun run lint && bun run typecheck && bun run test`, list each acceptance criterion with how it is met, tick the item in the checklist in docs/PRD.md, and propose a conventional commit message. Do not commit unless I say so.
