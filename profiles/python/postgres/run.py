import asyncio
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "python/worker")]
from cluster import cluster
from effects import inspect
from reads import reads
from reconcile import Gap
from schema import qualify
from suite import suite

plan = json.load(sys.stdin)
checks = {}
with cluster() as db:
    checks["migrations"] = qualify(db, plan)
    checks["effects"] = asyncio.run(inspect(db, plan, checks["migrations"]))
    if "reads" in plan["mandatory"]:
        try:
            checks["reads"] = asyncio.run(reads(db, checks))
        except (Gap, OSError, ValueError, EOFError, subprocess.SubprocessError) as err:
            checks["reads"] = {
                "links": [],
                "gaps": [f"read capture failed ({type(err).__name__})"],
                "violations": [],
            }
    if "commands" in plan["mandatory"]:
        checks["commands"] = asyncio.run(suite(db, plan, checks))
print(json.dumps({"version": 1, "binding": plan, "checks": checks}))
