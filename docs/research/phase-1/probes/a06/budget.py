"""Reproduce the file fan-in budget with a pinned dependency-cruiser executable."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile


binary = str(Path(sys.argv[1]).resolve())
with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    src = root / "src"
    src.mkdir()
    (src / "leaf.mjs").write_text("export const value = 1;\n")
    (src / "hub.mjs").write_text("export { value } from './leaf.mjs';\n")
    rules = [
        {
            "name": f"fan-in-{severity}",
            "severity": severity,
            "from": {},
            "module": {"path": "^src/hub", "numberOfDependentsMoreThan": threshold},
        }
        for severity, threshold in [("warn", 1), ("error", 2)]
    ]
    config = {"forbidden": rules}
    (root / "rules.json").write_text(json.dumps(config))

    for count in range(1, 4):
        (src / f"consumer{count}.mjs").write_text("import './hub.mjs';\n")
        command = [binary, "src", "--metrics", "--config", "rules.json", "--output-type"]
        run = subprocess.run([*command, "json"], cwd=root, capture_output=True, text=True)
        gate = subprocess.run([*command, "err"], cwd=root, capture_output=True, text=True)
        if not run.stdout.strip():
            sys.exit(run.stderr)
        result = json.loads(run.stdout)
        hub = next(module for module in result["modules"] if module["source"] == "src/hub.mjs")
        actual = sorted(item["rule"]["name"] for item in result["summary"]["violations"])
        expected = [[], ["fan-in-warn"], ["fan-in-error", "fan-in-warn"]][count - 1]
        assert actual == expected and run.returncode == 0, (actual, run.returncode)
        assert gate.returncode == int(count == 3), gate.stdout + gate.stderr
        assert len(hub["dependents"]) == count and len(hub["dependencies"]) == 1
        assert abs(hub["instability"] - 1 / (count + 1)) < 1e-8
        print(f"fan-in={count} fan-out=1 I={hub['instability']:.3f} {actual} "
              f"json={run.returncode} err={gate.returncode}")
