import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "python/worker")]
from cluster import cluster
from schema import qualify

plan = json.load(sys.stdin)
checks = {}
with cluster() as db:
    checks["migrations"] = qualify(db, plan)
print(json.dumps({"version": 1, "binding": plan, "checks": checks}))
