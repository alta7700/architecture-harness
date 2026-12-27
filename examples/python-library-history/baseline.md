# Active loans · independent review packet

**Pending review and a separate decision.** This packet implements the display query described in [Later](architecture/brief.md) under the [approved design](../../openspec/changes/add-python-library-profile/design.md) at `deba49d439b592a3b0f430fac6e9869105495e49`. [The stage 4 decision](../../openspec/changes/add-python-library-profile/decisions/04-postgres.md) authorizes the exercise. No return operation, adoption, project OpenSpec initialization or deployment is included.

## Inspect the exact chain

From a full Harness checkout run in Bash.

```bash
set -euo pipefail
harness=$PWD
history="$PWD/examples/python-library-history"
first=03dbec6d50585a8bd01f811608983baa84efd5de
service=f8dfb70accd1dc90708470db7a7e7e224ac5ab92
settings=44e907cb640a7643f601af28d9247167235958ce
pin=44ffc8931dbc43a02947bb46c8e1250d5a532d19
export PRODUCER=8e1c83fc00c70b44779801ec9496f5d9bf57cdde
root=$(mktemp -d /private/tmp/ah5-review.XXXXXXXX)
project="$root/project"
(
  cd "$history"
  echo '060490ad0a5c9bf0193a9d1fdb7f0905e69ff0c7b683e0668b1fa05d5f8f5c12  service.bundle' | shasum -a 256 -c -
  echo '85209d13b53f09ba6dc9d89ea1d7293ac3026f89a3b499ca5dfced7c9bdb9e58  baseline.bundle' | shasum -a 256 -c -
  for name in first-loan service baseline; do git bundle verify "$name.bundle"; done
  test "$(git bundle list-heads first-loan.bundle)" = "$first refs/heads/dev"
  test "$(git bundle list-heads service.bundle)" = "$service refs/heads/dev"
  test "$(git bundle list-heads baseline.bundle)" = "$pin refs/heads/dev"
)
git clone -q -b dev "$history/baseline.bundle" "$project"
git -C "$project" fsck --full --strict
test "$(git -C "$project" rev-list "$first..HEAD")" = "$(printf '%s\n' "$pin" "$settings" "$service")"
git -C "$project" diff --check "$first" "$pin"
git -C "$project" diff "$first" "$service"
git -C "$project" diff "$service" "$settings"
git -C "$project" diff "$settings" "$pin"
git diff b706a47c43a71f1529133c962c4105ffa8828ce7 HEAD -- profiles/python
echo "$project"
```

[The service bundle](service.bundle) ends at the runnable application. [The full bundle](baseline.bundle) adds exactly two proposals. The [earlier bundle and replay](first-loan.md) remain independent. The local clone's origin is a file. Inspect the service's own AGENTS.md, README.md and tests before the checker reports.

| Revision | Review questions |
| --- | --- |
| Service | Does authentication determine the reader even when the client supplies a reader parameter? Compare both filtered SQL statements with the interleaved writer test. Follow Lending release before the bulk Catalog lookup. Confirm no Catalog dependency can affect issuance. |
| Settings | Review the business obligations and allowed effects in .architecture/intent.json against the brief and design. Compare .architecture/bindings.json to both independent runs and actual sources. Check both configuration variants, registrations, exercised operations, SDK, SQL spans, prepared shapes, observers and owners. Challenge generated omissions as well as additions. |
| Pin | Confirm only .architecture/runner.json changes. Check binary digests, driver, worker and extension manifests from the prior Harness producer in a separate installation. Check the reviewer's copy has no adoption record. |

The proposal in .architecture/project.json names the service and ordered migrations. It permits no cross-context import edges. The suggested warnings match observed distinct imported contexts (zero each) and maximum function complexity (Catalog 3, Lending 5). No hard threshold or exception is proposed. These values have no authority here.

## Rebuild and challenge the proposals

Use the [runner prerequisites and full replay](../../profiles/python/baseline/README.md). For an offline check of the [retained evidence](../../profiles/python/evidence/baseline.md), continue in the same shell. This installation needs the pre-provisioned dependencies and native pins. It requires no database start.

```bash
export PATH="/opt/homebrew/bin:$PATH" UV_OFFLINE=1 npm_config_offline=true
git clone -q --no-hardlinks --no-checkout "$harness" "$root/producer"
git -C "$root/producer" checkout -q --detach "$PRODUCER"
kit="$root/checker"
(
  cd "$root/producer"
  node profiles/python/install.mjs "$kit"
  node profiles/python/install-discovery.mjs "$kit"
  node profiles/python/install-postgres.mjs "$kit"
)
profiles/python/baseline/verify-stored "$kit" "$project"
node --input-type=module - "$kit" "$project" <<'JS'
import {readFileSync} from 'node:fs';
const [kit,project]=process.argv.slice(2);
const {digest}=await import(kit+'/node_modules/architecture-harness/dist/core/public.js');
for (const name of ['project','intent','bindings','runner'])
  console.log(name,digest(JSON.parse(readFileSync(project+'/.architecture/'+name+'.json'))));
JS
```

Expected canonical JSON digests from the installed core follow. The bundle hashes above cover bytes.

| Document | SHA-256 |
| --- | --- |
| project | `012330a61fd704f4cfa8e323c5cc4ac614ec77c0b0e4b2e42926320ff43e2a67` |
| intent | `29044d83da4ac1caad4ac82827b02e73c2bf94728656f29d5d435fd4925b262d` |
| bindings | `bd95a29c383ef45ef35e02d0eb76df1a3fad9ac58ffadd27f0e1af1f1f438f28` |
| runner | `cfbebbaf7bb7faab2ce69fecc690f597d7551a8cc0ebf147d21fd83c5dea9661` |

## Decision boundary

The independent reviewer must give a reasoned verdict on the entire service → settings → pin chain and the Harness diff. Return discrepancies for correction before adoption. The [reader](../../profiles/python/discovery/policy.mjs) expects a separate review commit after the pin, with `architecture/reviews/baseline.json` containing service, settings, pin, reviewer, verdict and reason. Only a genuine independent finding of conformance can supply the value `conforms`. The identities and authority require external verification.

Only after a distinct explicit decision can the controller select an adoption commit. The protected record in `.architecture/adoption.json` would bind a decision id, origin (settings), pin, review commit, reviewer, distinct maintainer, reason, binding (project digest), runnerBinding (runner digest) and hard decisions (empty for this proposal). Verify the exact full chain and diff independently. A matching JSON shape alone cannot establish authorization. A fresh checkout of that base must then pass both jobs and join, with negative controls for failure and incompleteness. Task 5.6 remains open. No feature candidate or change to these inputs is authorized by this packet.
