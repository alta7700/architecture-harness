"""Compare inherited cases only, retaining the original plans and evidence."""

import json
import os
import sys
from pathlib import Path

kit, work, base = map(Path, sys.argv[1:])
sys.path.insert(0, str(kit / "postgres"))
from compare import TRIALS, fingerprint, stable, validate
from reconcile import require

results = {}
project = Path.cwd()
for key in ("old", "parent", "one", "two"):
    os.chdir(base if key in ("old", "parent") else project)
    report = json.loads((work / (key + "-pg.json")).read_bytes())
    errors = []
    missing = []
    raw, reads = validate(report, errors, missing)
    require(not errors and not missing, "unverified inherited scenario")
    results[key] = stable({k: raw[k] for k in TRIALS}, reads)
    require(results[key] == results["old"], "changed legacy outcome " + key)
print(
    json.dumps(
        {
            "trials": len(TRIALS),
            "canonical": {k: fingerprint(v) for k, v in results.items()},
        }
    )
)
