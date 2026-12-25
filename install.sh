#!/usr/bin/env bash
# Installs the qa-automation-pro-skill and qa-test-reviewer skills and the qa-automation-reviewer agent for Claude Code.
#
# Usage:
#   ./install.sh                     user level: ~/.claude (available in every project)
#   ./install.sh --project <dir>     project level: <dir>/.claude (commit it to share with the team)
#   ./install.sh --link              symlink instead of copy (edits in this repo apply immediately)
#   ./install.sh --uninstall [--project <dir>]
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="$HOME/.claude"
LINK=0
UNINSTALL=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project)
      if [[ ! -d "${2:-}" ]]; then echo "Folder not found: ${2:-(none given)}. Use --project <existing folder>." >&2; exit 2; fi
      TARGET="$(cd "$2" && pwd)/.claude"; shift ;;
    --link) LINK=1 ;;
    --uninstall) UNINSTALL=1 ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

SKILLS=(qa-automation-pro-skill qa-test-reviewer)
AGENT_SRC="$REPO_DIR/agents/qa-automation-reviewer.md"
AGENT_DST="$TARGET/agents/qa-automation-reviewer.md"
# Earlier names of the main skill: removed so two copies never compete for the same requests.
OLD_SKILLS=(qa-automation-framework qa-automation-pro)

remove_all() {
  for skill in "${SKILLS[@]}"; do rm -rf "${TARGET:?}/skills/$skill"; done
  for old in "${OLD_SKILLS[@]}"; do rm -rf "${TARGET:?}/skills/$old"; done
  rm -rf "$AGENT_DST"
}

if [[ $UNINSTALL -eq 1 ]]; then
  remove_all
  echo "Removed the skills and the agent from $TARGET"
  exit 0
fi

mkdir -p "$TARGET/skills" "$TARGET/agents"
remove_all

for skill in "${SKILLS[@]}"; do
  if [[ $LINK -eq 1 ]]; then
    ln -s "$REPO_DIR/skills/$skill" "$TARGET/skills/$skill"
  else
    cp -R "$REPO_DIR/skills/$skill" "$TARGET/skills/$skill"
  fi
done
if [[ $LINK -eq 1 ]]; then ln -s "$AGENT_SRC" "$AGENT_DST"; else cp "$AGENT_SRC" "$AGENT_DST"; fi
chmod +x "$TARGET/skills/qa-automation-pro-skill/scripts/"*.mjs

echo "Installed into $TARGET"
echo "  skill: qa-automation-pro-skill   (/qa-automation-pro-skill, or just ask Claude to build, migrate or fix tests)"
echo "  skill: qa-test-reviewer          (review without the agent, e.g. in other AI tools)"
echo "  agent: qa-automation-reviewer    (ask Claude to review the tests with the qa-automation-reviewer agent)"
echo "Restart Claude Code (or start a new session) to load them."
