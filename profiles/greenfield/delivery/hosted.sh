#!/bin/bash
# Called only by the approved application workflow on GitHub's disposable Linux runner.
set -euo pipefail
kit=$(cd "$(dirname "$0")" && pwd)
source_project=$(cd "$1" && pwd)
result=$2
mkdir -p "$result"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
git init -q --bare "$work/input"
git -C "$work/input" fetch -q --no-tags "$source_project" \
  "$SOURCE:refs/heads/candidate" "$POLICY:refs/heads/policy" "$BASE:refs/heads/base"
checker=()
schema_mode=$(node "$kit/../start/schema.mjs" mode "$source_project" "$POLICY")
if [[ "$schema_mode" == verified ]]; then
  test "$BASE" = "$POLICY" || { echo "The application and schema jobs must use the same admitted base." >&2; exit 2; }
  node "$kit/../start/setup.mjs" install-project "$work/checker" "$source_project" "$POLICY"
  export HARNESS_CHECKER="$work/checker"
  node "$kit/../start/schema.mjs" plan "$source_project" "$POLICY" "$SOURCE" "$HARNESS_CHECKER" > /dev/null
  checker=(-v "$work/checker:/checker:ro" -e HARNESS_CHECKER=/checker)
fi
node "$kit/guard.mjs" "$source_project" "$POLICY" "$SOURCE"
docker build --quiet -t harness-application-worker "$kit/worker"
# Docker Desktop reaches a host database via host.docker.internal on its standard bridge.
network=host
if [[ "$(uname -s)" == Darwin ]]; then network=bridge; fi
worker=(docker run --rm --init --network "$network" --shm-size=1g
  -v "$kit:/kit:ro" -v "$kit/../start:/kit-start:ro" -v "$work/input:/input:ro" -v "$result:/result:rw"
  "${checker[@]}" -e BASE -e SOURCE -e POLICY -e "EVENT=$GITHUB_EVENT_NAME")
"${worker[@]}" -e DATABASE_URL -e STAGE=checks harness-application-worker /bin/bash /kit/worker/run.sh
if [[ "$GITHUB_EVENT_NAME" == push ]]; then
  "${worker[@]}" -e STAGE=build harness-application-worker /bin/bash /kit/worker/run.sh
fi
