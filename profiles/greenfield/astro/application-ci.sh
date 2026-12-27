#!/usr/bin/env bash
# Run only the application job, in a disposable worker without repository credentials.
set -euo pipefail
kit=$(cd "$(dirname "$0")/.." && pwd -P)
project=$(cd "$1" && pwd -P)
mkdir -p "$2"
result=$(cd "$2" && pwd -P)
[[ "$BASE" =~ ^[0-9a-f]{40}$ && "$HEAD" =~ ^[0-9a-f]{40}$ ]]
git -C "$project" merge-base --is-ancestor "$BASE" "$HEAD"
input=$(mktemp -d)
trap 'rm -rf -- "$input"' EXIT
git init -q --bare "$input/project"
git -C "$input/project" fetch -q --no-tags "$project" "$BASE:refs/heads/base" "$HEAD:refs/heads/candidate"
checker=()
if [[ "$(node "$kit/start/schema.mjs" mode "$project" "$BASE")" == verified ]]; then
  node "$kit/start/setup.mjs" install-project "$input/checker" "$project" "$BASE"
  if ! node "$kit/start/schema.mjs" plan "$input/project" "$BASE" "$HEAD" "$input/checker" > /dev/null; then
    node -e 'console.log(JSON.stringify({base:process.env.BASE, head:process.env.HEAD, stage:"verify migration inputs", tasks:[], verdict:{exit:2,status:"incomplete"}}))' > "$result/application.json"
    exit 2
  fi
  checker=(-v "$input/checker:/checker:ro" -e HARNESS_CHECKER=/checker)
fi
worker=$(docker build --quiet "$kit/delivery/worker")
network=host
if [[ "$(uname -s)" == Darwin ]]; then network=bridge; fi
status=0
docker run --rm --init --network "$network" --shm-size=1g \
  -v "$kit/delivery:/kit:ro" -v "$kit/start:/kit-start:ro" \
  -v "$input/project:/input:ro" -v "$result:/result:rw" \
  -e BASE -e "SOURCE=$HEAD" -e "POLICY=$BASE" -e EVENT=pull_request -e STAGE=checks \
  "${checker[@]}" -e DATABASE_URL "$worker" /bin/bash /kit/worker/run.sh || status=$?
if [[ -d "$result/application.json.site" ]]; then
  tar -C "$result/application.json.site" -cf "$result/site.tar" .
fi
if [[ -d "$result/application.json.admin" ]]; then
  tar -C "$result/application.json.admin" -cf "$result/admin.tar" .
fi
exit "$status"
