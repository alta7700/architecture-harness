"""Recheck each capture before removing execution-local identities for comparison."""

import json
import sys
from copy import deepcopy
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "python/worker")]
from reads import verify
from reconcile import Gap, require
from suite import BASIC, RACES, RECOVERY, verdict
from trial import command, sha

TRIALS = [*BASIC, *RACES, *RECOVERY]


def fingerprint(data):
    return sha(
        json.dumps(
            data, sort_keys=True, ensure_ascii=False, separators=(",", ":")
        ).encode()
    )


def validate(report):
    backend = report["evidence"]["backend"]
    payload = backend["payload"]
    plan = backend["plan"]
    checks = payload["checks"]
    require(
        backend["version"] == payload["version"] == 1
        and payload["binding"] == plan
        and plan["input"] == report["input"],
        "payload binding",
    )
    require(
        plan["scope"] == "service"
        and plan["probe"] == "full"
        and plan["manifest"]["job"] == "architecture"
        and plan["mandatory"] == ["migrations", "effects", "commands", "reads"]
        and set(checks) == set(plan["mandatory"]),
        "mandatory coverage",
    )
    require(
        report["verdict"]["exit"] == 0
        and all(not p["gaps"] and not p["violations"] for p in checks.values()),
        "unqualified capture",
    )
    for side in ("base", "head"):
        rev = report["input"][side + "Commit"]
        require(
            command("git", "rev-parse", rev + "^{tree}").strip()
            == report["input"][side + "Tree"],
            "wrong tree",
        )
    for path, entry in plan["sources"].items():
        require(
            path.startswith(("src/", "db/"))
            and command(
                "git", "rev-parse", report["input"]["headCommit"] + ":" + path
            ).strip()
            == entry["blob"]
            and sha(Path(path).read_bytes()) == entry["sha256"],
            "source mismatch",
        )
    raw = checks["commands"]["raw"]
    require(set(raw) == set(TRIALS), "missing or extra command trial")
    checked = verdict(plan, checks, TRIALS, raw)
    require(
        not checked["gaps"] and not checked["violations"],
        str(checked["gaps"] + checked["violations"]),
    )
    require(checked["links"] == checks["commands"]["links"], "substituted participant")
    read = checks["reads"]
    cases = {
        "one": ("ada", 0, 20),
        "twenty": ("ada", 0, 20),
        "anonymous": ("", 0, 3),
        "closed": ("ada", 0, 3),
        "responder": ("ada", 0, 3),
    }
    cases.update(
        {
            f"{name}-{offset}": (name, offset, 3)
            for name in ("ada", "ben")
            for offset in (0, 3, 6, 9)
        }
    )
    require(set(read["raw"]) == set(cases), "missing read trial")
    proof = {"diagnostics": {}, "links": [], "violations": []}
    for name, item in read["raw"].items():
        verify(name, item, cases[name], checks, proof)
    require(not proof["violations"], str(proof["violations"]))
    require(
        proof["links"] == read["links"] and proof["diagnostics"] == read["diagnostics"],
        "substituted read observations",
    )
    require(fingerprint(payload) == backend["rawSha256"], "raw digest mismatch")
    return raw, read["raw"]


def stable(raw, reads):
    # Only a proved HTTP receipt can refer to the successful attempt in its trial.
    result = {}
    for name, trial in raw.items():
        calls = []
        for call in trial["calls"]:
            http = call["http"]
            body = http["body"]
            if http["status"] == 201:
                body = {
                    "reader": body["reader"],
                    "copy": body["copy_id"],
                    "receiptFor": [
                        name,
                        http["operation"],
                        http["request"]["reader"],
                        http["request"]["key"],
                    ],
                }
            calls.append(
                [
                    http["operation"],
                    http["request"],
                    http["status"],
                    http["client"],
                    body,
                ]
            )
        result[name] = {
            "calls": calls,
            "committed": [
                [a[k] for k in ("reader", "operation", "request_key", "copy_id")]
                for a in trial["after"]["rows"]["attempts"]
            ],
        }
    result["reads"] = {k: v["call"]["http"]["body"] for k, v in reads.items()}
    return result


def controls(report):
    rejected = {}

    def swap(raw):
        a = raw["copy-0"]["calls"][0]["http"]
        b = raw["copy-1"]["calls"][1]["http"]
        a["body"], b["body"] = b["body"], a["body"]

    def reassign(raw):
        raw["success"]["steps"][0], raw["success"]["steps"][1] = (
            raw["success"]["steps"][1],
            raw["success"]["steps"][0],
        )

    def totals(read):
        for key in ("ada-0", "ben-0"):
            read[key]["call"]["http"]["body"]["total"] = 6

    for name, edit in [
        ("exchanged receipts", lambda raw, c: swap(raw)),
        (
            "business clock",
            lambda raw, c: c["reads"]["raw"]["one"]["call"]["http"]["body"]["items"][
                0
            ].update(issued_at="2028-02-29T00:00:00Z"),
        ),
        (
            "generated time",
            lambda raw, c: raw["single"]["calls"][0]["http"]["body"].update(
                issued_at="2028-01-01T00:00:00Z"
            ),
        ),
        ("reassigned snapshots", lambda raw, c: reassign(raw)),
        (
            "SQL",
            lambda raw, c: raw["single"]["calls"][0]["trace"]["events"][2].update(
                sql="SELECT 1"
            ),
        ),
        ("participant", lambda raw, c: c["commands"]["links"][0].update(pid=-1)),
        (
            "operation",
            lambda raw, c: raw["single"]["calls"][0]["trace"].update(
                operation="GET /wrong"
            ),
        ),
        ("wrong actors", lambda raw, c: totals(c["reads"]["raw"])),
        ("missing observation", lambda raw, c: raw["abort"].pop("pending")),
    ]:
        copy = deepcopy(report)
        checks = copy["evidence"]["backend"]["payload"]["checks"]
        edit(checks["commands"]["raw"], checks)
        try:
            validate(copy)
        except Gap as e:
            require(
                str(e) != "raw digest mismatch", "semantic control reached digest check"
            )
            rejected[name] = str(e)
        else:
            raise ValueError("accepted " + name)
    return rejected


def compare(paths):
    files = [Path(p).read_bytes() for p in paths]
    left, right = map(json.loads, files)
    verified = [validate(x) for x in (left, right)]
    plans = [r["evidence"]["backend"]["plan"] for r in (left, right)]
    require(
        plans[0]["execution"] != plans[1]["execution"]
        and {**plans[0], "execution": None} == {**plans[1], "execution": None},
        "execution identity or protected plan",
    )
    require(
        left["evidence"]["backend"]["payload"]["checks"]["effects"]["database"][
            "cluster"
        ]
        != right["evidence"]["backend"]["payload"]["checks"]["effects"]["database"][
            "cluster"
        ],
        "reused cluster",
    )
    a, b = [stable(*pair) for pair in verified]
    require(a == b, "different stable attempts")
    return {
        "runs": [
            {
                "file": sha(blob),
                "raw": r["evidence"]["backend"]["rawSha256"],
                "execution": p["execution"],
                "input": p["input"],
            }
            for blob, r, p in zip(files, (left, right), plans, strict=True)
        ],
        "attempts": a,
        "controls": controls(left),
    }


if __name__ == "__main__":
    try:
        print(json.dumps(compare(sys.argv[1:])))
    except (Gap, ValueError, KeyError, IndexError, TypeError, OSError) as err:
        print(json.dumps({"incomplete": str(err)}))
        sys.exit(2)
