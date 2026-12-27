"""Recheck each capture before removing execution-local identities for comparison."""

import json
import sys
from copy import deepcopy
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "python/worker")]
from clock_cases import mutate
from reads import verify
from reconcile import Gap, require
from suite import RETURNS, BASIC, RACES, RECOVERY, verdict
from trial import command, sha

TRIALS = [*BASIC, *RACES, *RECOVERY]


def fingerprint(data):
    return sha(
        json.dumps(
            data, sort_keys=True, ensure_ascii=False, separators=(",", ":")
        ).encode()
    )


ERRORS = (Gap, ValueError, KeyError, IndexError, TypeError, OSError, AttributeError)


def outcome(findings, gaps):
    return {
        "exit": 2 if gaps else 1 if findings else 0,
        "blocking": findings,
        "incomplete": gaps,
    }


def validate(report, findings, gaps):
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
    for key, check in checks.items():
        findings.extend(key + ": " + v for v in check["violations"])
        gaps.extend(key + ": " + v for v in check["gaps"])
    if report["verdict"]["exit"] and not (findings or gaps):
        gaps.append("unqualified capture")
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
    required = TRIALS + (list(RETURNS) if plan["authority"].get("transition") else [])
    if set(raw) != set(required):
        gaps.append("missing or extra command trial")
    checked = verdict(plan, checks, required, raw)
    findings.extend(checked["violations"])
    for message in checked["gaps"]:
        # Dispatch and observer checks explicitly compare two present records.
        # If these disagree attribution is incomplete and the contradiction survives.
        if message.endswith(
            (
                ": dispatch, SQL or binds",
                ": process or operation",
                ": stale step snapshot",
            )
        ):
            findings.append(message)
        gaps.append(message)
    if not checked["gaps"] and checked["links"] != checks["commands"]["links"]:
        findings.append("substituted participant")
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
    if set(read["raw"]) != set(cases):
        gaps.append("missing read trial")
    proof = {"diagnostics": {}, "links": [], "violations": []}
    for name, item in read["raw"].items():
        try:
            verify(name, item, cases[name], checks, proof)
        except ERRORS as err:
            gaps.append(name + ": " + str(err))
    findings.extend(proof["violations"])
    if not gaps and (
        proof["links"] != read["links"] or proof["diagnostics"] != read["diagnostics"]
    ):
        findings.append("substituted read observations")
    if fingerprint(payload) != backend["rawSha256"]:
        gaps.append("raw digest mismatch")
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


def controls(report, edges=None):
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

    extra = []
    if report["evidence"]["backend"]["plan"]["authority"].get("transition"):

        def swap_returns(raw, c):
            a = raw["return-copy-0"]["calls"][1]["http"]
            b = raw["return-other"]["calls"][1]["http"]
            require(
                a["body"] != b["body"] and a["request"]["key"] != b["request"]["key"],
                "indistinguishable receipts",
            )
            a["body"], b["body"] = b["body"], a["body"]

        def duplicate(raw, c):
            events = raw["return-key-1"]["after"]["rows"]["outbox"]
            events.append(next(e for e in events if e["operation"] == "return"))

        extra = [
            ("second return event", duplicate),
            ("swapped returns", swap_returns),
            ("missing return order", lambda raw, c: raw.pop("return-copy-1")),
            (
                "unrelated return wait",
                lambda raw, c: raw["return-key-1"]["wait"].update(target="0"),
            ),
            (
                "wrong return key",
                lambda raw, c: raw["return-copy-1"]["after"]["rows"]["attempts"][
                    -1
                ].update(request_key="wrong"),
            ),
            (
                "changed closure",
                lambda raw, c: raw["return-ack"]["after"]["rows"]["loans"][0].update(
                    returned_at="2027-01-01T00:00:00Z"
                ),
            ),
            (
                "return combined",
                lambda raw, c: (duplicate(raw, c), raw.pop("return-key-0")),
            ),
        ]

        for case in (
            "first",
            "last",
            "before",
            "after",
            "future",
            "rollback",
            "missing",
            "inverted",
            "other session",
            "combined",
        ):
            extra.append(
                ("clock " + case, lambda raw, c, case=case: mutate(c["commands"], case))
            )

    if edges is None:
        edges = {}
    for name, edit in extra + [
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
        ("combined", lambda raw, c: (swap(raw), raw["abort"].pop("pending"))),
    ]:
        copy = deepcopy(report)
        checks = copy["evidence"]["backend"]["payload"]["checks"]
        edit(checks["commands"]["raw"], checks)
        backend = copy["evidence"]["backend"]
        backend["rawSha256"] = fingerprint(backend["payload"])
        findings, gaps = [], []
        validate(copy, findings, gaps)
        result = outcome(findings, gaps)
        if name in ("clock first", "clock last"):
            require(result["exit"] == 0, "rejected microsecond boundary " + name)
            edges[name] = result
            continue
        if name.startswith("clock "):
            gap = name in (
                "clock missing",
                "clock inverted",
                "clock other session",
                "clock combined",
            )
            violation = not gap or name == "clock combined"
            require(
                result["exit"] == (2 if gap else 1),
                "wrong clock classification: " + name,
            )
            if gap:
                require(
                    any("incomplete closure clock" in g for g in gaps),
                    "missing clock gap",
                )
            if violation:
                require(
                    any(
                        "closure time outside protected server interval" in f
                        for f in findings
                    ),
                    "missing clock violation",
                )
        require(result["exit"] != 0, "accepted " + name)
        if name in (
            "exchanged receipts",
            "generated time",
            "business clock",
            "wrong actors",
            "participant",
            "second return event",
            "swapped returns",
            "wrong return key",
            "changed closure",
        ):
            require(result["exit"] == 1, "expected violation: " + name)
        if name in (
            "missing observation",
            "combined",
            "return combined",
            "missing return order",
            "unrelated return wait",
        ):
            require(result["exit"] == 2, "expected gap: " + name)
        if name in ("combined", "return combined"):
            require(bool(findings), "lost violation")
        rejected[name] = result
    rejected["stable difference"] = differences({"one": 1}, {"one": 2})
    require(rejected["stable difference"]["exit"] == 1, "unexplained stable difference")
    return rejected


def differences(a, b):
    return outcome(
        [
            "Different verified outcome for " + k
            for k in sorted(set(a) | set(b))
            if a.get(k) != b.get(k)
        ],
        [],
    )


def compare(paths):
    files = [Path(p).read_bytes() for p in paths]
    verified, reports, findings, gaps = [], [], [], []
    for data in files:
        try:
            report = json.loads(data)
            reports.append(report)
            verified.append(validate(report, findings, gaps))
        except ERRORS as err:
            gaps.append(str(err))
    if findings or gaps:
        return {"verdict": outcome(findings, gaps), "files": list(map(sha, files))}
    left, right = reports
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
    edges = {}
    rejected = controls(left, edges)
    return {
        "verdict": differences(a, b),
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
        "controls": rejected,
        **({"clockBoundaries": edges} if edges else {}),
    }


if __name__ == "__main__":
    try:
        result = compare(sys.argv[1:])
        print(json.dumps(result))
        sys.exit(result["verdict"]["exit"])
    except ERRORS as err:
        print(json.dumps({"incomplete": str(err)}))
        sys.exit(2)
