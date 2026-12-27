# Active loans · independent review packet

**Historical proposal.** See the [later review and adoption](adopted.md). This packet implements the display query described in [Later](architecture/brief.md) under the [approved design](../../openspec/changes/archive/2026-12-27-add-python-library-profile/design.md) at `deba49d439b592a3b0f430fac6e9869105495e49`. [The stage 4 decision](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/04-postgres.md) authorizes the exercise. No return operation, adoption, project OpenSpec initialization or deployment is included.

## Corrected packet

The earlier settings and pin in Harness `5ee49e04d8b94d652a3b3cd31a395b39c492e024` are superseded. Independent review identified a command READ on lending.outbox that belongs solely to the observer. The service bundle was rebuilt from the same service commit and remained byte-identical. The replacement baseline bundle preserves that service as the direct parent of the revised settings. The generated bindings are unchanged. Only the excess READ and corresponding intent digest changed in the settings. The new pin records the corrected producer. Review the [complete access matrix, mutant and witness separation](../../profiles/python/evidence/baseline.md#independent-review-correction--outbox-access) before deciding on the chain.

## Inspect the exact chain

From a full Harness checkout run in Bash.

```bash
set -euo pipefail
harness=$PWD
history="$PWD/examples/python-library-history"
first=03dbec6d50585a8bd01f811608983baa84efd5de
service=f8dfb70accd1dc90708470db7a7e7e224ac5ab92
settings=40f285335f84ec6e33e17b297b846477616f116b
pin=934e44b7a3a0662711f992338af2370523b45e39
export PRODUCER=021c44eaeda768ea44242cc027516cf0379c2215
root=$(mktemp -d /private/tmp/ah5-review.XXXXXXXX)
project="$root/project"
(
  cd "$history"
  echo '060490ad0a5c9bf0193a9d1fdb7f0905e69ff0c7b683e0668b1fa05d5f8f5c12  service.bundle' | shasum -a 256 -c -
  echo '956fe63268519413a7c3164aac475c603c5789673dd8131790127f9c298064ef  baseline.bundle' | shasum -a 256 -c -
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
| project | `01661f3bde5bff9e37aba552f02132970d28ebdad47ed49786259fc6330548f9` |
| intent | `4eb891d4249579f19d84a54aad147f1253695c47a70da1c72cc11eb549ce864c` |
| bindings | `bd95a29c383ef45ef35e02d0eb76df1a3fad9ac58ffadd27f0e1af1f1f438f28` |
| runner | `bd6ded9082001213b41abc45b2b256b3c0ec21898be17f3f473a8d3a0fc4708e` |

## Decision boundary

The independent reviewer must give a reasoned verdict on the entire service → settings → pin chain and the Harness diff. Return discrepancies for correction before adoption. The [reader](../../profiles/python/discovery/policy.mjs) expects a separate review commit after the pin, with `architecture/reviews/baseline.json` containing service, settings, pin, reviewer, verdict and reason. Only a genuine independent finding of conformance can supply the value `conforms`. The identities and authority require external verification.

Only after a distinct explicit decision can the controller select an adoption commit. The protected record in `.architecture/adoption.json` would bind a decision id, origin (settings), pin, review commit, reviewer, distinct maintainer, reason, binding (project digest), runnerBinding (runner digest) and hard decisions (empty for this proposal). Verify the exact full chain and diff independently. A matching JSON shape alone cannot establish authorization. A fresh checkout of that base must then pass both jobs and join, with negative controls for failure and incompleteness. Task 5.6 was still open at this checkpoint. No feature candidate or change to these inputs is authorized by this packet.
