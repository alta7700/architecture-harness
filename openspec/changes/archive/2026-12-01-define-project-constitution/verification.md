# Constitution verification

## Maintainer acceptance

On 2026-12-01 the maintainer accepted the [Phase 2 handoff at 004fa2b](https://github.com/alta7700/architecture-harness/commit/004fa2bfc896b688b2ce3156256c447b9baaceb9) after the independent review below. The delivered catalog is revision 1. The checks below reproduce the submission at that commit. In the archived checkout, run `openspec validate project-constitution --type spec --strict` to validate the synchronized specification.

## Independent implementation verdict

**Ready for maintainer acceptance.** On 2026-12-01 an independent implementation reviewer checked the [full change from approved design to reviewed implementation](https://github.com/alta7700/architecture-harness/compare/819f8d9f4fde76a1da642420137ae1346c78554d...64c49d20d3f4965d34b621527514d2a7fb17b1aa) against all fifteen acceptance scenarios and both accepted ADRs. The reviewed policy is catalog revision `1` at commit `64c49d20d3f4965d34b621527514d2a7fb17b1aa`. The [implementation tree](https://github.com/alta7700/architecture-harness/tree/64c49d20d3f4965d34b621527514d2a7fb17b1aa/docs/constitution) has Git tree ID `5f4de0d57ac65346a33092f72cc1432c26113730`.

The first review of `198ba84` found two gaps. OWN-01 now explicitly blocks writes to a known dataset with zero or multiple owners, exercised by W8. The receipt approval now binds the public response to both D1 and C1. A3 shows a response the edited schema admits while the unchanged design still forbids it. The reviewer rechecked both corrections and reported no unresolved findings.

| Independent check | Outcome |
| --- | --- |
| Apply the catalog to the synthetic cases | The reviewer traced the owner and former-owner writes, unknown target and owner, dependency edges and context cycle, incomplete checker, exception expiry and pattern choice. For promotion P1–P4 the results were warning, warning, warning and hard-limit failure. |
| Apply versioned approval and conformance | A1/A2 preserve the approved checkout guarantee. A3/A4 return to the maintainer. R1 holds acceptance, R2 records the correction, and M2 traces the changed model to both the approval and verdict. |
| Validate policy artifacts | Python 3.13.5 found ten unique, referenced rules and verified both fixture digests. With JSON Schema Draft 2020-12 the reviewer confirmed that a title-only object fails C1 and passes the A3 variant. A correctly typed two-field object passes both, and an invalid field type fails both. |
| Validate OpenSpec and references | The named change and full workspace passed strict validation. The reviewer checked the implementation's local references, anchors and pinned Git references to the accepted materials. |

The implementer also ran the checks below on a clean export of the reviewed commit. Injecting a duplicate rule ID or modifying the approved contract fixture caused each verification run to fail as expected. Rerunning the earlier [boundary probe](https://github.com/alta7700/architecture-harness/blob/edc88d1c1e5c94d8e367c66d00a791f24c678f77/docs/research/phase-1/findings/A05.md) returned exits 0/1/1/2 for clean, direction, internal import and cycle. The [budget probe](https://github.com/alta7700/architecture-harness/blob/edc88d1c1e5c94d8e367c66d00a791f24c678f77/docs/research/phase-1/findings/A06.md) reproduced a reported error with JSON exit 0. The [duplication probe](https://github.com/alta7700/architecture-harness/blob/edc88d1c1e5c94d8e367c66d00a791f24c678f77/docs/research/phase-1/findings/A08.md) reproduced divergent eligibility decisions with a green graph check. These are observations on dependency-cruiser 18.9.0. The write-ownership CI verdicts in the new examples remain policy expectations.

## Reproduce the artifact checks

Run these checks from the repository root with Python 3 and OpenSpec 2.2.0. They inspect the policy and its evidence. Application CI behavior in the worked cases is an expected verdict for a future profile.

```sh
python3 - <<'PY'
import hashlib
import json
import re
from pathlib import Path

root = Path("docs/constitution")
catalog = json.loads((root / "rules.json").read_text())
assert catalog["revision"] == "1"
rules = catalog["rules"]
ids = [rule["id"] for rule in rules]
assert ids and len(ids) == len(set(ids))
assert all(re.fullmatch(r"[A-Z]+-[0-9]{2}", value) for value in ids)
assert {r["kind"] for r in rules} == {"mandatory", "configurable-budget", "conditional-pattern"}
for rule in rules:
    for field in ("owner", "scope", "obligation", "consequence"):
        assert isinstance(rule[field], str) and rule[field].strip(), (rule["id"], field)
    evidence = rule["evidence"]
    assert isinstance(evidence, list) and evidence
    assert all(isinstance(item, str) and item.strip() for item in evidence)

examples = root / "examples"
guide = (root / "README.md").read_text()
cases = (examples / "cases.md").read_text()
receipt = (examples / "receipt-review.md").read_text()
references = set(re.findall(r"\b[A-Z]+-[0-9]{2}\b", "\n".join((guide, cases, receipt))))
assert references == set(ids), references.symmetric_difference(ids)
for filename in ("receipt-design.md", "receipt-contract.json"):
    assert hashlib.sha256((examples / filename).read_bytes()).hexdigest() in receipt

contract = json.loads((examples / "receipt-contract.json").read_text())
required = set(contract["$defs"]["CheckoutResponse"]["required"])
title_only = {"title": "Sample title"}
assert required == {"receiptId", "title"}
assert not required.issubset(title_only)
assert (required - {"receiptId"}).issubset(title_only)
print(f"{len(ids)} unique rules with evidence and references; both fixture digests and case A3 verified")
PY
openspec validate define-project-constitution --strict
openspec validate --all --strict
```

The A3 assertions test the change to the required-field list. The human reviewer assesses its significance for the approved public guarantee. Phase 3 will design the project binding format and update path, the analyzer interface for complete write-target and graph evidence, and the OpenSpec hooks for revision-bound approval and architecture sync.
