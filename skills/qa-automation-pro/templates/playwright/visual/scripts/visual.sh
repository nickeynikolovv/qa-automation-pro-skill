#!/usr/bin/env bash
# Runs the visual project inside the Playwright Docker image that matches the installed @playwright/test
# version, so screenshots are identical locally and in CI.
#   scripts/visual.sh             compare against the baselines
#   scripts/visual.sh --update    write new baselines (review them before committing)
# Extra arguments go to `playwright test`. A local app must be reachable from the container:
# use http://host.docker.internal:<port> as BASE_URL.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -p "require('@playwright/test/package.json').version")
IMAGE="mcr.microsoft.com/playwright:v${VERSION}-noble"

ARGS=(--project=visual)
if [[ "${1:-}" == "--update" ]]; then
  ARGS+=(--update-snapshots)
  shift
fi

# Already inside the Playwright image (e.g. a GitLab job with `image: mcr.microsoft.com/playwright:...`):
# run directly. If the image and @playwright/test versions differ, Playwright reports missing browsers.
if [[ -d /ms-playwright ]]; then
  echo "Visual tests inside the Playwright image (expected ${IMAGE})"
  VISUAL=1 exec npx playwright test "${ARGS[@]}" "$@"
fi

command -v docker >/dev/null || { echo "Docker is required for visual tests." >&2; exit 2; }

# Pass through only the variables the tests read (the .env file is mounted with the project).
ENV_ARGS=(-e VISUAL=1)
while IFS= read -r name; do ENV_ARGS+=(-e "$name"); done < <(compgen -e | grep -E '^(CI|BASE_URL|API_URL|TEST_[A-Z0-9_]+|DATABASE_URL)$' || true)

echo "Visual tests in ${IMAGE}"
docker run --rm --ipc=host "${ENV_ARGS[@]}" -v "$PWD":/work -w /work "$IMAGE" npx playwright test "${ARGS[@]}" "$@"
