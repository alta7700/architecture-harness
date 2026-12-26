"""Reconcile the captured SQL, prepared metadata, observers and actual HTTP values again."""

import json
import sys
from copy import deepcopy
from pathlib import Path

kit = Path(sys.argv[1])
sys.path[:0] = [str(kit / path) for path in ("postgres", "python/worker")]
from reads import verify
from reconcile import Gap

checks = json.loads(Path(sys.argv[2]).read_bytes())["evidence"]["backend"]["payload"][
    "checks"
]


def trial(name, case, edit=None):
    raw = deepcopy(checks["reads"]["raw"][name])
    proof = {"effects": deepcopy(checks["effects"])}
    if edit:
        edit(raw["call"]["http"]["body"]["items"], raw, proof["effects"]["links"])
    result = {"violations": [], "links": [], "diagnostics": {}}
    try:
        verify(name, raw, case, proof, result)
    except Gap as err:
        return [str(err)]
    return result["violations"]


def swap(items, raw, links):
    row = items[0]
    row["reader"], row["copy_id"] = row["copy_id"], row["reader"]


def prepared(items, raw, links):
    next(
        link
        for link in links
        if len(link["parameters"]) == 3 and link["operation"].startswith("GET")
    )["parameters"][0] = "int8"


for name, raw in checks["reads"]["raw"].items():
    actor = raw["call"]["http"]["request"]["reader"]
    offset = int(name.split("-")[1]) if "-" in name else 0
    assert not trial(name, (actor, offset, 20 if name in ("one", "twenty") else 3)), (
        name
    )
print("Read trials", len(checks["reads"]["raw"]))
case = ("ada", 0, 3)
assert not trial("ada-0", case) and not trial("closed", case)
for label, edit in [
    ("swap", swap),
    ("null", lambda items, *_: items[0].update(returned_at=items[0]["issued_at"])),
    ("duplicate", lambda items, *_: items.append(items[0])),
    ("timestamp", lambda items, *_: items[0].update(issued_at="2028-02-29T00:00:00Z")),
    ("parameter", prepared),
    (
        "closed",
        lambda items, raw, _: raw["call"]["trace"]["activity"].__setitem__(0, True),
    ),
    (
        "returned active",
        lambda items, *_: items.insert(
            0, checks["reads"]["raw"]["ada-0"]["call"]["http"]["body"]["items"][0]
        ),
    ),
]:
    reasons = trial(
        "closed" if label in ("closed", "returned active") else "ada-0", case, edit
    )
    assert reasons, label
    print(label, reasons)
