"""Run fresh trials or verify the stored synthetic raw records and negative controls."""

import json
import subprocess
import sys
import tempfile
from copy import deepcopy
from pathlib import Path

from reconcile import Gap, reconcile, require
from trial import command, sha, trial

HEAD = "03dbec6d50585a8bd01f811608983baa84efd5de"
TREE = "f2e73585c55a6a5cea3bc763deda25ffcb088b32"
CASES = {"baseline": 0, "repeat": 0, "escape": 1, "blind": 2}


def checkout(bundle, dest):
    require(
        sha(bundle.read_bytes())
        == "71ffeb3a4bafee4c001aaa936de5c1ecd1eba6d2d59c2c5b0cb3be2f5c9ea62b",
        "bundle pin",
    )
    command("git", "clone", "-q", "-b", "dev", bundle, dest)
    require(
        command("git", "rev-parse", "HEAD", "HEAD^{tree}", cwd=dest).splitlines() == [HEAD, TREE],
        "first loan revision",
    )


def alter(raw, control):
    copy = deepcopy(raw)
    events = copy["client"]["events"]
    if control == "drop":
        events.pop(3)
    elif control == "server":
        copy["server"].pop(
            next(
                i
                for i, r in enumerate(copy["server"])
                if "INSERT INTO lending.loans" in r["message"]
            )
        )
    elif control == "ambiguous":
        events[3]["site"] = events[2]["site"]
    elif control == "task":
        events[3]["task"] += 1
    elif control == "bind":
        events[1]["args"][1] = "two"
    elif control == "stale":
        copy["after"]["snapshot"] = copy["before"]["snapshot"]
    elif control in ("unfinished", "pending"):
        xid = max(r["txid"] for r in copy["server"])
        copy["after"]["snapshot"] = (
            f"{xid}:{xid}:" if control == "unfinished" else f"{xid}:{xid + 1}:{xid}"
        )
    elif control == "role":
        for row in copy["server"]:
            if row.get("user") == "borrower":
                row["user"] = "witness"
    elif control == "permission":
        events[2]["result"] = {"eligible": False}
    elif control in ("copies", "loans"):
        read = next(
            e for e in events if e["sql"].startswith("SELECT") and "lending." + control in e["sql"]
        )
        read["result"] = None if control == "copies" else {"loan_id": 99}
    elif control == "observer":
        del copy["after"]
    else:
        raise ValueError(control)
    return copy


def encode(data):
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def qualify(project, folder, replay):
    results = {}
    for variant, expected in CASES.items():
        path = folder / (variant + ".json")
        if not replay:
            path.write_text(encode(trial(project, variant)))
        raw = json.loads(path.read_bytes())
        require(
            raw["variant"] == variant and raw["client"]["asyncpg"] == "0.32.0", "variant and driver"
        )
        verdict = reconcile(project, raw)
        require(
            verdict["exit"] == expected
            and bool(verdict["violations"]) == (variant in ("escape", "blind")),
            variant + ": " + str(verdict["gaps"]),
        )
        results[variant] = dict(rawSha256=sha(path.read_bytes()), run=raw["run"], **verdict)
        if variant in ("repeat", "escape"):
            for name in (
                "drop",
                "server",
                "ambiguous",
                "task",
                "bind",
                "observer",
                "stale",
                "unfinished",
                "pending",
                "role",
                "permission",
                "copies",
                "loans",
            ):
                negative = reconcile(project, alter(raw, name))
                require(
                    negative["exit"] == 2 and negative["violations"] == verdict["violations"], name
                )
                results[variant + "-" + name] = negative
    summary = folder / "results.json"
    if replay:
        require(json.loads(summary.read_bytes()) == results, "stored results differ")
    else:
        summary.write_text(encode(results))
    for k, v in results.items():
        print(k, v["exit"], len(v["links"]), v["violations"], v["gaps"])


if __name__ == "__main__":
    try:
        mode, bundle, folder = sys.argv[1:]
        require(mode in ("capture", "replay"), "capture or replay")
        if mode == "capture":
            Path(folder).mkdir(parents=True)
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp) / "loan"
            checkout(Path(bundle).resolve(), project)
            qualify(project, Path(folder), mode == "replay")
    except (Gap, LookupError, OSError, TypeError, ValueError, subprocess.SubprocessError) as error:
        print("Incomplete attribution:", type(error).__name__, str(error)[:350], file=sys.stderr)
        sys.exit(2)
