#!/usr/bin/env bash
# Blocks Claude from editing secrets, lockfiles, applied migrations and used prompt versions.
# Exit 2 = block the edit and tell Claude why.
INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty')
FILE_PATH="${FILE_PATH//\\//}"
[ -z "$FILE_PATH" ] && exit 0

case "$FILE_PATH" in
  *.env.example) exit 0 ;;
  *.env|*.env.*)
    echo "Blocked: $FILE_PATH holds secrets. Edit .env.example instead and tell the user which variable to add." >&2
    exit 2 ;;
  *bun.lock|*bun.lockb)
    echo "Blocked: don't edit bun.lock by hand. Run bun install/add instead." >&2
    exit 2 ;;
  */packages/db/drizzle/*.sql)
    if [ -f "$FILE_PATH" ]; then
      echo "Blocked: $FILE_PATH is an existing migration. Change packages/db/src/schema and run db:generate to create a new one." >&2
      exit 2
    fi ;;
  */packages/ai/prompts/extract.v*.ts)
    if [ -f "$FILE_PATH" ] && [ -f "$CLAUDE_PROJECT_DIR/packages/ai/prompts/.locked" ] && grep -qxF "$(basename "$FILE_PATH")" "$CLAUDE_PROJECT_DIR/packages/ai/prompts/.locked"; then
      echo "Blocked: $(basename "$FILE_PATH") is a locked prompt version used in evals. Create the next version file instead." >&2
      exit 2
    fi ;;
esac
exit 0
