import asyncio
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "python/worker")]
from cluster import cluster
from effects import inspect
from schema import qualify

plan = json.load(sys.stdin)
checks = {}
with cluster() as db:
    checks["migrations"] = qualify(db, plan)
    checks["effects"] = asyncio.run(inspect(db, plan, checks["migrations"]))
print(json.dumps({"version": 1, "binding": plan, "checks": checks}))
