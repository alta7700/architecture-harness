"""Translate the trusted reconciler's output into the common evidence contract."""

import json
import sys
import tempfile
from pathlib import Path

from probe import checkout
from reconcile import reconcile


def payload(plan, raw, result):
    links = []
    for i, link in enumerate(result["links"]):
        attempt = link["attempt"]
        operation = link["owner"] + "." + link["operation"]
        obligation = "/".join((operation, attempt["reader"], attempt["key"]))
        link["obligation"] = obligation
        for kind, origin in (
            ("source", "source-frame"),
            ("execution", "driver-and-server"),
            ("outcome", "rollback-and-snapshot"),
        ):
            links.append(
                {
                    "obligation": obligation,
                    "operation": operation,
                    "kind": kind,
                    "origin": origin,
                    "run": raw["run"],
                    "witness": i,
                }
            )
    return {
        "version": 1,
        "binding": plan,
        "links": links,
        "gaps": result["gaps"],
        "violations": result["violations"],
        "adapter": {"witnesses": result["links"], "raw": raw},
    }


if __name__ == "__main__":
    packet = json.load(sys.stdin)
    with tempfile.TemporaryDirectory() as tmp:
        project = Path(tmp) / "loan"
        checkout(Path(sys.argv[1]), project)
        result = reconcile(project, packet["raw"])
        print(json.dumps(payload(packet["binding"], packet["raw"], result)))
