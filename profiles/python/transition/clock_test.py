"""Replay the independent T1 control on both predicates, then index the new witnesses."""

import gzip
import json
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta
from pathlib import Path

kit, work, harness = map(Path, sys.argv[1:])
sys.path[:0] = [str(kit / "postgres"), str(kit / "python/worker")]
from clock_cases import mutate, witnesses
from closure import server_time
from compare import fingerprint
from reconcile import require, session
from semantics import interpret
from trial import sha

FIRST = "dfc5ecd6515ec04af00bc77b66650677d0c35d6c"
PREFIX = "profiles/python/"


def historical(rev, name):
    return subprocess.check_output(
        [
            "git",
            "--no-replace-objects",
            "-C",
            harness,
            "show",
            rev + ":" + PREFIX + name,
        ]
    )


def load(name):
    return json.loads((work / (name + ".json")).read_bytes())


def evidence(report):
    return report["evidence"]["backend"]["payload"]["checks"]["commands"]


def replay(directory, first, second, expected):
    check = json.loads(
        subprocess.check_output(
            [sys.executable, "-IB", directory / "recheck.py"], input=first.read_bytes()
        )
    )
    run = subprocess.run(
        [sys.executable, "-IB", directory / "compare.py", first, second],
        capture_output=True,
        check=False,
    )
    comparison = json.loads(run.stdout)["verdict"]
    require(
        run.returncode == expected
        and comparison == check
        and check["exit"] == expected,
        "wrong control outcome",
    )
    if expected:
        require(
            check["blocking"]
            == ["return-ack: closure time outside protected server interval"]
            and not check["incomplete"],
            "ambiguous T1 failure",
        )
    return {"recheck": check, "comparison": comparison}


def regression():
    previous = json.loads(historical(FIRST, "evidence/return/proposal.json"))
    new = load("proposal")
    for key in (
        "base",
        "head",
        "tree",
        "checkpoint",
        "approval",
        "settings",
        "project",
        "intent",
        "bindings",
        "schema",
        "sdk",
        "client",
    ):
        require(previous[key] == new[key], "unexpected protected change " + key)
    for key in ("pin", "producer", "runner"):
        require(previous[key] != new[key], "stale " + key)
    old = previous["producer"]
    reports = [
        json.loads(
            gzip.decompress(
                historical(FIRST, "evidence/return/" + name + "-architecture.json.gz")
            )
        )["postgres"]
        for name in ("one", "two")
    ]
    first = reports[0]
    backend = first["evidence"]["backend"]
    require(
        backend["plan"]["tools"]["producer"] == old
        and fingerprint(backend["payload"]) == backend["rawSha256"],
        "wrong first report",
    )
    commands = evidence(first)
    event, lower, upper = witnesses(commands, "return-ack")
    original = interpret(event)["writes"]["returned_at"]
    original_hash = backend["rawSha256"]
    times = [r["timestamp"] for r in commands["raw"]["return-ack"]["server"]]
    mutate(commands, "future")
    changed = interpret(event)["writes"]["returned_at"]
    require(
        times == [r["timestamp"] for r in commands["raw"]["return-ack"]["server"]],
        "rewritten independent time",
    )
    backend["rawSha256"] = fingerprint(backend["payload"])
    with tempfile.TemporaryDirectory(dir=work) as tmp:
        root = Path(tmp)
        # Reconstruct just the old predicate. The worker, parser and discovery
        # sources it consumes have identical bytes across this correction.
        for name in ("python", "node_modules", "discovery"):
            (root / name).symlink_to(kit / name)
        before = root / "postgres"
        before.mkdir()
        for name, expected in backend["plan"]["tools"]["postgres"].items():
            if name.endswith((".py", ".mjs")):
                data = historical(old, "postgres/" + name)
                require(sha(data) == expected, "changed historical checker")
                (before / name).write_bytes(data)
        for name in ("worker", "discovery"):
            subprocess.run(
                [
                    "git",
                    "--no-replace-objects",
                    "-C",
                    harness,
                    "diff",
                    "--exit-code",
                    old,
                    new["producer"],
                    "--",
                    PREFIX + name,
                ],
                check=True,
            )
        files = [root / "left.json", root / "right.json"]
        for path, report in zip(files, reports, strict=True):
            path.write_text(json.dumps(report))
        return {
            "reviewed": FIRST,
            "producer": old,
            "originalRaw": original_hash,
            "controlRaw": backend["rawSha256"],
            "original": original,
            "substitution": changed,
            "lower": lower["timestamp"],
            "upper": upper["timestamp"],
            "previous": replay(before, *files, 0),
            "corrected": replay(kit / "postgres", *files, 1),
        }


def observations(name):
    report = load(name + "-pg")
    commands = evidence(report)
    links = commands["links"]
    data = []
    for link in links:
        if link["action"] != "close":
            continue
        trial = link["trial"]
        capture = commands["raw"][trial]
        (call,) = [c for c in capture["calls"] if c["process"] == link["process"]]
        event = call["trace"]["events"][link["dispatch"]]
        (current,) = [
            l
            for l in links
            if l["trial"] == trial
            and l["pid"] == link["pid"]
            and l["action"] == "current"
        ]
        rows = {r["line_num"]: r for r in capture["server"] if r["pid"] == link["pid"]}
        lower = rows[current["line"] + 1]
        upper = rows[link["line"]]
        value = interpret(event)["writes"]["returned_at"]
        require(
            server_time(lower)
            <= datetime.fromisoformat(value)
            < server_time(upper) + timedelta(milliseconds=1),
            "unproved closure",
        )
        data.append(
            {
                "trial": trial,
                "mode": call["mode"],
                "key": link["request"]["key"],
                "session": link["session"],
                "xid": link["xid"],
                "completion": next(
                    sql
                    for sql, _, _ in session(list(rows.values()), "borrower")
                    if sql in ("COMMIT;", "ROLLBACK;")
                ),
                "readFinished": lower["timestamp"],
                "readLine": lower["line_num"],
                "update": upper["timestamp"],
                "updateLine": upper["line_num"],
                "bound": value,
            }
        )
    require(
        len(data) == 21 and sum(x["completion"] == "ROLLBACK;" for x in data) == 5,
        "incomplete return clock coverage",
    )
    return {
        "file": sha((work / (name + "-pg.json")).read_bytes()),
        "observations": data,
    }


compare = load("comparison")
require(
    compare["verdict"]["exit"] == 0
    and compare["controls"]["business clock"]["exit"] == 1,
    "unstable baseline",
)
require(
    all(
        compare["clockBoundaries"]["clock " + edge]["exit"] == 0
        for edge in ("first", "last")
    ),
    "precision boundary",
)
runs = [observations(n) for n in ("one", "two")]
for run, source in zip(runs, compare["runs"], strict=True):
    require(run["file"] == source["file"], "different comparison inputs")
# Report clock diversity as a diagnostic only. It is never an equivalence rule.
print(json.dumps({"regression": regression(), "runs": runs}, indent=2))
