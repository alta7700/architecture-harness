#!/bin/bash
set -euo pipefail
umask 022
# /kit and /input are read-only. Only the supervisor can write /result.
export WORKSHOP_BROWSER_MODULE=/opt/browser/node_modules/playwright
export HARNESS_TASK_UID=1000
cp -R --no-preserve=ownership /input /tmp/project.git
git --git-dir=/tmp/project.git rev-parse --verify "$SOURCE^{commit}"
mkdir -p /tmp/application-home /tmp/build
chown 1000:1000 /tmp/application-home /tmp/build
run_application=(setpriv --reuid=1000 --regid=1000 --clear-groups --no-new-privs env -i
  "PATH=$PATH" HOME=/tmp/application-home CI=true)
if [[ "$STAGE" == build ]]; then
  tree=$(GIT_NO_REPLACE_OBJECTS=1 git --git-dir=/tmp/project.git rev-parse "$SOURCE^{tree}")
  # The worker owns this disposable copy. The event repository remains mounted read-only.
  chown -R 1000:1000 /tmp/project.git
  "${run_application[@]}" GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory 'GIT_CONFIG_VALUE_0=*' \
    node /kit/package.mjs /tmp/project.git "$SOURCE" /tmp/build/candidate.tar
  test -f /tmp/build/candidate.tar && test ! -L /tmp/build/candidate.tar
  install -m 0644 /tmp/build/candidate.tar /result/candidate.tar
  node /kit/build-receipt.mjs /result "$SOURCE" "$tree"
  exit 0
fi
run_application+=("DATABASE_URL=$DATABASE_URL" "HARNESS_POSTGRES_URL=$DATABASE_URL")
export HARNESS_POSTGRES_URL="$DATABASE_URL"
if [[ "$(node /kit-start/schema.mjs mode /tmp/project.git "$BASE")" == verified ]]; then
  node /kit-start/schema.mjs prepare /tmp/project.git "$BASE" "$SOURCE" "$HARNESS_CHECKER" > /dev/null
else
  mkdir /tmp/migration
  git --git-dir=/tmp/project.git archive "$POLICY" | tar --warning=no-timestamp -xf - -C /tmp/migration
  chown -R 1000:1000 /tmp/migration
  (cd /tmp/migration && "${run_application[@]}" npm ci --include=dev --ignore-scripts --no-audit --no-fund && "${run_application[@]}" node /kit-start/migrate.mjs)
fi
extra=()
if [[ "$BASE" == "$SOURCE" && "$EVENT" == push ]]; then extra=(--full); fi
if [[ "$EVENT" == upgrade-proposal ]]; then extra=(--full --upgrade-projection /projection.json); fi
node /kit/nx/run.mjs --project /tmp/project.git --base "$BASE" --head "$SOURCE" --policy "$POLICY" \
  --report /result/application.json "${extra[@]}"
