#!/bin/sh
# Runs the browser tests in the pinned Playwright image, on a laptop and in CI alike.
# Run it through `pnpm e2e`, which builds the playground first. Arguments go to `playwright test`,
# for example `pnpm e2e --update-snapshots` or `pnpm e2e --project chromium`.
# `pnpm perf` sets E2E_CONFIG to the performance measurements, PERF_MODE to the length of the run, and PERF_ONLY to the charts of `--only`.
# `pnpm package-check` sets E2E_SITE to the apps that it built from the packed files, and E2E_CONFIG to the tests for them.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

image=$(cat e2e/PLAYWRIGHT_IMAGE)
version=$(node -p "require('./e2e/package.json').devDependencies['@playwright/test']")
case "$image" in
    "mcr.microsoft.com/playwright:v${version}-noble@sha256:"*) ;;
    *)
        echo "e2e/PLAYWRIGHT_IMAGE must be the image for @playwright/test ${version}, pinned by digest." >&2
        exit 2
        ;;
esac
site=${E2E_SITE:-$root/playground/dist}
config=${E2E_CONFIG:-playwright.config.ts}
case "$config" in
    playwright.config.ts | playwright.package.config.ts | playwright.perf.config.ts) ;;
    *)
        echo "E2E_CONFIG must be playwright.config.ts, playwright.package.config.ts or playwright.perf.config.ts." >&2
        exit 2
        ;;
esac
if [ -z "${E2E_SITE:-}" ]; then
    if [ ! -f playground/dist/index.html ] || [ ! -f playground/dist/react.html ]; then
        echo "playground/dist was not found. Run 'pnpm e2e', which builds it first." >&2
        exit 2
    fi
elif [ ! -d "$site" ]; then
    echo "E2E_SITE must be a folder: $site" >&2
    exit 2
fi

# The image is large, so it is pulled only when it is missing. The digest identifies the content.
if ! docker image inspect "$image" > /dev/null 2>&1; then
    docker pull --platform linux/amd64 "$image"
fi

# The tests run on a copy of the sources next to their own install of Playwright, so that nothing
# in the node_modules of this checkout is shared with the container.
work=$(mktemp -d)
# dash does not run the EXIT trap when a signal ends the script, so the signals end it through `exit`.
trap 'rm -rf "$work"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
pnpm --filter e2e deploy "$work/app" > /dev/null
find "$work/app" -mindepth 1 -maxdepth 1 ! -name node_modules ! -name package.json -exec rm -rf {} +
mkdir "$work/app/dist" "$work/app/screenshots" "$work/app/test-results"
cp -R e2e/tests e2e/package-tests e2e/perf-tests e2e/perf-stats.ts e2e/perf-budget.ts e2e/playwright.config.ts e2e/playwright.package.config.ts e2e/playwright.perf.config.ts e2e/serve.ts "$work/app/"
mkdir -p e2e/screenshots e2e/test-results
rm -rf e2e/test-results/*

# The container has no network and no capabilities, and runs as the current user so that the files it writes
# belong to that user. It shares no IPC namespace, ports or names with other containers.
docker run --rm --init \
    --platform linux/amd64 \
    --network none \
    --cap-drop ALL \
    --security-opt no-new-privileges \
    --user "$(id -u):$(id -g)" \
    --cpus 4 \
    --memory 6g \
    --shm-size 1g \
    --tmpfs /tmp \
    --env HOME=/tmp \
    ${CI:+--env CI="$CI"} \
    ${PERF_MODE:+--env PERF_MODE="$PERF_MODE"} \
    ${PERF_ONLY:+--env PERF_ONLY="$PERF_ONLY"} \
    --volume "$work/app:/work:ro" \
    --volume "$site:/work/dist:ro" \
    --volume "$root/e2e/screenshots:/work/screenshots" \
    --volume "$root/e2e/test-results:/work/test-results" \
    --workdir /work \
    "$image" \
    node node_modules/@playwright/test/cli.js test --config "$config" "$@"
