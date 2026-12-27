"""Insert a real extra read in a disposable copy. Never update trusted intent."""

import asyncio
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

kit, report = map(Path, sys.argv[1:])
sys.path[:0] = [str(kit / "postgres"), str(kit / "python/worker")]
from cluster import cluster
from effects import inspect
from reconcile import parameters, require, session
from returns import OP, execute
from scenarios import capture
from schema import qualify
from trial import sha
from verify import judge


async def probe(db, plan, links):
    # Locate both sites in the independently produced inventory, including binds.
    (read,) = [
        l
        for l in links
        if l["operation"] != OP
        and any(e["target"] == "lending.permissions" for e in l["effects"])
    ]
    (claim,) = [
        l
        for l in links
        if l["operation"] == OP
        and any(
            e["target"] == "lending.attempts" and e["action"] == "INSERT"
            for e in l["effects"]
        )
    ]
    lookup = next(l for l in links if l["operation"] == OP and l["columns"])
    site = claim["site"]
    path = Path(site["path"])
    lines = path.read_text().splitlines(True)
    index = site["end"]
    indent = lines[index][: len(lines[index]) - len(lines[index].lstrip())]
    lines.insert(
        index,
        indent
        + "await "
        + lookup["site"]["method"]
        + "("
        + repr(read["sql"])
        + ", "
        + claim["args"][0]
        + ")\n",
    )
    path.write_text("".join(lines))
    plan["sources"][str(path)] = {"sha256": sha(path.read_bytes())}
    proof = qualify(db, plan)
    effects = await inspect(db, plan, proof)
    violations = effects["violations"]
    require(
        violations == [f"unpermitted access {OP} lending READ lending.permissions"],
        "extra access not blocked",
    )
    raw = await capture(db, proof, "return-other", execute)
    result = judge(raw, plan, {"migrations": proof, "effects": effects})
    item = raw["calls"][1]
    (event,) = [e for e in item["trace"]["events"] if e["sql"] == read["sql"]]
    require(
        event["args"] == ["ada"]
        and event["result"] == {"eligible": True}
        and item["http"]["status"] == 200,
        "extra read not exercised",
    )
    records = session(
        [r for r in raw["server"] if r["pid"] == event["pid"]], "borrower"
    )
    (hit,) = [
        r
        for sql, r, _ in records
        if sql == event["sql"] and r.get("detail") == parameters(event["args"])
    ]
    require(
        hit["txid"] > 0 and event["site"]["line"] == index + 1 and result["exit"] == 2,
        "unattributed negative",
    )
    require(
        "lending.permissions" not in plan["authority"]["inputs"]["return"]["access"],
        "self grant",
    )
    return {
        "exit": 2,
        "blocking": violations,
        "incomplete": result["gaps"],
        "session": hit,
        "dispatch": event,
        "status": item["http"]["status"],
        "source": plan["sources"][str(path)],
        "raw": raw,
        "effects": effects,
    }


backend = json.loads(report.read_bytes())["postgres"]["evidence"]["backend"]
plan = backend["plan"]
with tempfile.TemporaryDirectory(dir="/private/tmp") as work:
    for name, expected in plan["sources"].items():
        path = Path(work) / name
        require(
            path.resolve().is_relative_to(work) and name.startswith(("src/", "db/")),
            "bad fixture",
        )
        path.parent.mkdir(parents=True, exist_ok=True)
        data = subprocess.check_output(
            ["git", "show", plan["input"]["headCommit"] + ":" + name]
        )
        require(sha(data) == expected["sha256"], "mutated input")
        path.write_bytes(data)
    os.chdir(work)
    with cluster() as db:
        print(
            json.dumps(
                asyncio.run(
                    probe(db, plan, backend["payload"]["checks"]["effects"]["links"])
                )
            )
        )
