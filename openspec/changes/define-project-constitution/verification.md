# Constitution verification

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
