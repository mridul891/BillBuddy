#!/usr/bin/env bash
# Formats the file Claude just edited. Silent no-op until Prettier is installed.
INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty')
[ -z "$FILE_PATH" ] && exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0

case "$FILE_PATH" in
  *.ts|*.tsx|*.js|*.mjs|*.json|*.md|*.css|*.yml|*.yaml)
    if [ -x node_modules/.bin/prettier ]; then
      node_modules/.bin/prettier --write --ignore-unknown "$FILE_PATH" >/dev/null 2>&1
    fi ;;
  *.py)
    command -v ruff >/dev/null 2>&1 && ruff format "$FILE_PATH" >/dev/null 2>&1 ;;
esac
exit 0
