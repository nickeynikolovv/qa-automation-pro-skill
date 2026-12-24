#!/usr/bin/env bash
# Quality gate for a Playwright or Jest/Axios test project: the "definition of done".
#
# Steps: dependencies -> prettier -> eslint -> tsc -> anti-pattern audit -> TODO(adapt) markers
#        -> tests -> stability (repeat runs, no retries)
#
# Usage: verify.sh [project-dir] [options]
#   --static          static checks only (no tests): use right after scaffolding
#   --quick           static checks + one test run (skip the stability run)
#   --stability-only  only the stability run
#   --repeat N        stability repetitions (default 3)
#   --grep PATTERN    limit test runs (Playwright --grep / Jest -t)
#   --strict          lint/audit warnings and TODO(adapt) markers fail the gate
#
# Exit code 0 only when every executed step passed.
set -uo pipefail

PROJECT_DIR=""
MODE="full"
REPEAT=3
GREP=""
STRICT=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --static) MODE="static" ;;
    --quick) MODE="quick" ;;
    --stability-only) MODE="stability" ;;
    --repeat) REPEAT="${2:?--repeat needs a number}"; shift ;;
    --grep) GREP="${2:?--grep needs a pattern}"; shift ;;
    --strict) STRICT=1 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    -*) echo "Unknown option: $1" >&2; exit 2 ;;
    *) PROJECT_DIR="$1" ;;
  esac
  shift
done

# Default project dir: the current directory, or the parent when this script lives in <project>/scripts.
if [[ -z "$PROJECT_DIR" ]]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  if [[ -f "$PWD/package.json" ]]; then PROJECT_DIR="$PWD"; else PROJECT_DIR="$(dirname "$SCRIPT_DIR")"; fi
fi
cd "$PROJECT_DIR" || { echo "Cannot cd into $PROJECT_DIR" >&2; exit 2; }
[[ -f package.json ]] || { echo "No package.json in $PROJECT_DIR" >&2; exit 2; }

if ls playwright.config.* >/dev/null 2>&1; then
  RUNNER="playwright"
elif ls jest.config.* >/dev/null 2>&1; then
  RUNNER="jest"
else
  echo "Neither playwright.config.* nor jest.config.* found in $PROJECT_DIR" >&2
  exit 2
fi

# Audit script: the project's own copy, else the one next to this script.
AUDIT="scripts/audit.mjs"
[[ -f "$AUDIT" ]] || AUDIT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/audit.mjs"

if [[ -t 1 ]]; then B=$'\e[1m'; G=$'\e[32m'; R=$'\e[31m'; Y=$'\e[33m'; D=$'\e[2m'; N=$'\e[0m'; else B=""; G=""; R=""; Y=""; D=""; N=""; fi

NAMES=(); RESULTS=(); TIMES=()
FAILED=0

step() {
  local name="$1"; shift
  echo ""
  echo "${B}▶ ${name}${N} ${D}($*)${N}"
  local start=$SECONDS
  if "$@"; then
    RESULTS+=("${G}PASS${N}")
  else
    RESULTS+=("${R}FAIL${N}"); FAILED=1
  fi
  NAMES+=("$name"); TIMES+=("$((SECONDS - start))s")
}

note() {
  NAMES+=("$1"); RESULTS+=("$2"); TIMES+=("-")
}

ensure_deps() {
  if [[ -d node_modules ]]; then return 0; fi
  if [[ -f package-lock.json ]]; then npm ci; else npm install; fi
}

lint() {
  if [[ $STRICT -eq 1 ]]; then npx eslint . --max-warnings=0; else npx eslint .; fi
}

audit() {
  if [[ $STRICT -eq 1 ]]; then node "$AUDIT" --strict; else node "$AUDIT"; fi
}

todo_markers() {
  local count
  count=$(grep -rn "TODO(adapt)" src tests 2>/dev/null | wc -l | tr -d ' ')
  if [[ "$count" -eq 0 ]]; then
    note "TODO(adapt) markers" "${G}NONE${N}"
  elif [[ $STRICT -eq 1 ]]; then
    grep -rn "TODO(adapt)" src tests
    note "TODO(adapt) markers" "${R}${count} LEFT${N}"; FAILED=1
  else
    note "TODO(adapt) markers" "${Y}${count} LEFT${N}"
  fi
}

run_tests() {
  if [[ "$RUNNER" == "playwright" ]]; then
    if [[ -n "$GREP" ]]; then npx playwright test --grep "$GREP"; else npx playwright test; fi
  else
    if [[ -n "$GREP" ]]; then npx jest -t "$GREP"; else npx jest; fi
  fi
}

run_stability() {
  if [[ "$RUNNER" == "playwright" ]]; then
    local args=(--repeat-each="$REPEAT" --retries=0 --workers=4 --reporter=dot)
    [[ -n "$GREP" ]] && args+=(--grep "$GREP")
    npx playwright test "${args[@]}"
  else
    local i
    for ((i = 1; i <= REPEAT; i++)); do
      echo "${D}Jest run $i/$REPEAT${N}"
      if [[ -n "$GREP" ]]; then npx jest --silent -t "$GREP" || return 1; else npx jest --silent || return 1; fi
    done
  fi
}

echo "${B}Quality gate${N}: $PROJECT_DIR (${RUNNER}, mode: ${MODE}$([[ $STRICT -eq 1 ]] && echo ', strict'))"

step "Dependencies" ensure_deps
if [[ "$MODE" != "stability" ]]; then
  step "Format (prettier)" npx prettier --check .
  step "Lint (eslint)" lint
  step "Types (tsc)" npx tsc --noEmit
  step "Anti-pattern audit" audit
  todo_markers
fi
if [[ "$MODE" == "full" || "$MODE" == "quick" ]]; then
  step "Tests" run_tests
fi
if [[ "$MODE" == "full" || "$MODE" == "stability" ]]; then
  step "Stability (x${REPEAT}, no retries)" run_stability
fi

echo ""
echo "${B}Summary${N}"
for i in "${!NAMES[@]}"; do
  printf "  %-34s %-16s %s\n" "${NAMES[$i]}" "${RESULTS[$i]}" "${D}${TIMES[$i]}${N}"
done
echo ""
if [[ $FAILED -eq 0 ]]; then
  echo "${G}${B}✔ Quality gate passed${N}"
else
  echo "${R}${B}✖ Quality gate failed${N}: fix the root cause of each FAIL above (never by adding waits, retries, or weaker assertions)."
fi
exit $FAILED
