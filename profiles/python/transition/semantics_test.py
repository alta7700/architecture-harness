"""Test semantic invariants independently of whitespace, condition order and bind indices."""

import json
import re
import sys
from copy import deepcopy
from pathlib import Path

kit, report = map(Path, sys.argv[1:])
sys.path[:0] = [str(kit / "postgres"), str(kit / "python/worker")]
from reconcile import Gap, require
from returns import returned, target
from semantics import interpret

raw = json.loads(report.read_bytes())["postgres"]["evidence"]["backend"]["payload"][
    "checks"
]["commands"]["raw"]
initial, item = raw["return-other"]["calls"]
receipt = initial["trace"]["events"]
issued = next(
    e["result"]
    for e in receipt
    if isinstance(e.get("result"), dict) and "issued_at" in e["result"]
)
actions = ["claim", "lookup", "copy", "current", "close", "complete", "event"]
tx = dict(
    zip(
        actions,
        [e for e in item["trace"]["events"] if e["stage"] == "work"],
        strict=True,
    ),
    actions=actions,
    end="COMMIT",
)


def check(candidate):
    issues = {"violations": []}
    returned(item, candidate, target(key="right"), 200, issued, issues)
    require(not issues["violations"], "incorrect result")


check(tx)
changed = deepcopy(tx)
for name in actions:
    event = changed[name]
    n = len(event["args"])
    event["args"].reverse()
    sql = re.sub(r"\$(\d+)", lambda m, n=n: "$" + str(n + 1 - int(m[1])), event["sql"])
    if "WHERE " in sql:
        prefix, where = sql.split("WHERE ")
        sql = prefix + "WHERE " + " AND ".join(reversed(where.split(" AND ")))
    event["sql"] = sql
    require(interpret(event) == interpret(tx[name]), "order-dependent binding")
check(changed)
outcomes = {"reordered conditions and binds": "matched"}
for name, field in [
    ("lookup", "reader"),
    ("complete", "request_key"),
    ("close", "returned_at"),
    ("current", "issued_at"),
    ("current", "copy_id"),
]:
    bad = deepcopy(tx)
    event = bad[name]
    before, where = event["sql"].split("WHERE ")
    terms = where.split(" AND ")
    target_terms = [term for term in terms if not term.strip().startswith(field)]
    require(len(target_terms) == len(terms) - 1, "failed to remove condition")
    event["sql"] = before + "WHERE " + " AND ".join(target_terms)
    try:
        check(bad)
    except Gap as error:
        outcomes[name + " without " + field] = str(error)
    else:
        raise ValueError("missing scope accepted")
print(json.dumps(outcomes))
