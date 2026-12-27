"""Exercise the installed comparator on two full captures and synthetic variants."""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

kit = Path(sys.argv[1])
sys.path.insert(0, str(kit / "postgres"))
from compare import fingerprint, validate

left, right = sys.argv[2:]
candidate = json.loads(Path(right).read_bytes())
backend = candidate["evidence"]["backend"]
checks = backend["payload"]["checks"]


def compare_variant(name, code):
    backend["rawSha256"] = fingerprint(backend["payload"])
    with tempfile.TemporaryDirectory() as directory:
        altered = Path(directory) / "variant.json"
        altered.write_text(json.dumps(candidate))
        run = subprocess.run(
            [sys.executable, "-IB", kit / "postgres/compare.py", left, altered],
            capture_output=True,
            check=False,
        )
        result = json.loads(run.stdout)["verdict"]
        assert run.returncode == result["exit"] == code, result
        print(name, result)
        return result


# Preserve every required field and decoded value. Change the consumer-visible
# envelope in one otherwise admissible run. It must survive per-run validation.
body = checks["reads"]["raw"]["ada-0"]["call"]["http"]["body"]
body["offset"] = 0
backend["rawSha256"] = fingerprint(backend["payload"])
findings, gaps = [], []
validate(candidate, findings, gaps)
assert not findings and not gaps
difference = compare_variant("different response envelope", 1)
assert difference["blocking"] == ["Different verified outcome for reads"]
assert not difference["incomplete"]
del body["offset"]
del checks["commands"]["raw"]["abort"]["pending"]
missing = compare_variant("missing pending observation", 2)
assert missing["incomplete"] and not missing["blocking"]
body["total"] += 1
mixed = compare_variant("wrong count with missing pending observation", 2)
assert "count isolation" in mixed["blocking"] and mixed["incomplete"]
