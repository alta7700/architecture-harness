#!/bin/bash
# Called only by the approved application workflow on GitHub's disposable Linux runner.
set -euo pipefail
kit=$(cd "$(dirname "$0")" && pwd)
source_project=$(cd "$1" && pwd)
result=$2
mkdir -p "$result"
work=$(mktemp -d)
git init -q --bare "$work/input"
git -C "$work/input" fetch -q --no-tags "$source_project" \
  "$SOURCE:refs/heads/candidate" "$POLICY:refs/heads/policy" "$BASE:refs/heads/base"
node "$kit/guard.mjs" "$source_project" "$POLICY" "$SOURCE"
docker build --quiet -t harness-application-worker "$kit/worker"
docker run --rm --init --network host --shm-size=1g \
  -v "$kit:/kit:ro" -v "$kit/../start:/kit-start:ro" -v "$work/input:/input:ro" -v "$result:/result:rw" \
  -e BASE -e SOURCE -e POLICY -e DATABASE_URL -e "EVENT=$GITHUB_EVENT_NAME" \
  harness-application-worker /bin/bash /kit/worker/run.sh
