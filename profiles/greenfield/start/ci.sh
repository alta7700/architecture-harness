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
profile=$(git show "$BASE:.architecture/project.json" | node -p "JSON.parse(require('node:fs').readFileSync(0)).profile")
case "$profile" in
  greenfield-astro@0.1.0) distribution=install-astro ;;
  greenfield-typescript@0.1.0) distribution=install ;;
  *) incomplete ;;
esac
node "$kit/setup.mjs" "$distribution" "$checker"
stage="install the accepted application lock"
npm ci --include=dev --ignore-scripts --no-audit --no-fund
stage="migrate the disposable verification database"
node "$kit/migrate.mjs"
stage="check the admitted feature"
# A driver violation is an expected nonzero status. Preserve its raw JSON and exit.
trap - ERR
exec node "$kit/run.mjs" check --checker "$checker" --project "$project" --base "$BASE" --head "$HEAD" > "$report"
