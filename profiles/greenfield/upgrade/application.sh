#!/usr/bin/env bash
# The application receives only its own disposable database and the event Git objects.
set -euo pipefail
kit=$(cd "$(dirname "$0")/.." && pwd -P)
project=$1 base=$2 source=$3 checker=$4 output=$5
scratch=$(mktemp -d)
database=''
cleanup() {
  if [[ -n "$database" ]]; then docker stop "$database" >/dev/null; fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
stage=git-input
trap 'echo "Harness worker failed during $stage" >&2' ERR
git init -q --bare "$scratch/project"
git -C "$scratch/project" fetch --quiet --no-tags "$project" "$base:refs/heads/base" "$source:refs/heads/source"
stage=worker-image
image=$(docker build -q "$kit/delivery/worker")
stage=application-database
database=$(docker run -d --rm -e POSTGRES_PASSWORD=fixture -e POSTGRES_DB=application_test \
  postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1)
for ((i=0;i<60;i++)); do
  if docker exec "$database" pg_isready -q -h 127.0.0.1; then break; fi
  sleep 1
done
mkdir -p "$output"
event=push
extra=(-e HARNESS_CHECKER=/checker)
if [[ $# == 8 ]]; then event=upgrade-proposal; extra+=(-v "$6:/projection.json:ro"); fi
stage=application-tasks
docker run --rm --init --shm-size=1g --network "container:$database" \
  -v "$kit/delivery:/kit:ro" -v "$kit/start:/kit-start:ro" -v "$checker:/checker:ro" \
  -v "$scratch/project:/input:ro" -v "$output:/result:rw" "${extra[@]}" \
  -e "BASE=$base" -e "SOURCE=$source" -e "POLICY=$base" -e "EVENT=$event" \
  -e STAGE=checks -e DATABASE_URL=postgresql://postgres:fixture@127.0.0.1:5432/application_test \
  "$image" /bin/bash /kit/worker/run.sh
if [[ "$event" == upgrade-proposal ]]; then
  stage=independent-installation
  node "$7/profiles/greenfield/start/setup.mjs" "$8" "$scratch/target-checker" >/dev/null
  stage=application-schema
  docker run --rm --init --read-only --network "container:$database" \
    -v "$kit/upgrade:/upgrade:ro" -v "$scratch/project:/input:ro" -v "$scratch/target-checker:/target:ro" \
    -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0=/input \
    -e DATABASE_URL=postgresql://postgres:fixture@127.0.0.1:5432/application_test \
    "$image" node /upgrade/application-observation.mjs /input "$base" "$source" /target > "$output/installation-and-schema.json"
fi
