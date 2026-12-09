#!/usr/bin/env bash
# GitHub prepares a pristine checkout of the event base. The head stays in Git's object database.
set -euo pipefail
kit=$(cd "$(dirname "$0")" && pwd -P)
project=$(cd "$1" && pwd -P)
checker=$2
report=$3
stage="check event inputs"
incomplete() {
  node -e 'console.log(JSON.stringify({stage:process.argv[1],verdict:{exit:2,status:"incomplete"}}))' "$stage" > "$report"
  exit 2
}
trap incomplete ERR
cd "$project"
[[ "$BASE" =~ ^[0-9a-f]{40}$ && "$HEAD" =~ ^[0-9a-f]{40}$ ]]
[[ "$(git rev-parse HEAD)" == "$BASE" ]]
git diff --quiet "$BASE" --
[[ -z "$(git ls-files --others --exclude-standard)" ]]
git merge-base --is-ancestor "$BASE" "$HEAD"
stage="resolve the accepted project adoption"
git cat-file -e "$BASE:.architecture/adoption.json"
stage="install the pinned checker"
node "$kit/setup.mjs" install-project "$checker" "$project" "$BASE"
stage="resolve and migrate the disposable verification database"
if [[ "$(node "$kit/schema.mjs" mode "$project" "$BASE")" == verified ]]; then
  node "$kit/schema.mjs" prepare "$project" "$BASE" "$HEAD" "$checker" > /dev/null
else
  npm ci --include=dev --ignore-scripts --no-audit --no-fund
  node "$kit/migrate.mjs"
fi
stage="check the admitted feature"
# A driver violation is an expected nonzero status. Preserve its raw JSON and exit.
trap - ERR
exec node "$kit/run.mjs" check --checker "$checker" --project "$project" --base "$BASE" --head "$HEAD" > "$report"
