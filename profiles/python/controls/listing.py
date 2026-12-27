"""Run the project's HTTP examples on disposable source variants."""

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

root = Path.cwd()
for name, index in (("page", 0), ("count", 1)):
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        for folder in ("src", "tests", "scripts", "db"):
            shutil.copytree(
                folder, work / folder, ignore=shutil.ignore_patterns("__pycache__")
            )
        shutil.copy(root / "pyproject.toml", work)
        path = work / "src/library/modules/lending/infrastructure/listing.py"
        predicate = "reader=$1 AND"
        parts = path.read_text().split(predicate)
        assert len(parts) == 3
        joins = [predicate, predicate]
        joins[index] = "$1::text IS NOT NULL AND"
        path.write_text(parts[0] + joins[0] + parts[1] + joins[1] + parts[2])
        run = subprocess.run(
            [
                "scripts/with-db",
                "scripts/check",
                "tests/integration/test_listing.py::test_pages",
            ],
            cwd=work,
            check=False,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            env=dict(
                os.environ, PATH=str(root / ".venv/bin") + ":" + os.environ["PATH"]
            ),
        )
        assert (
            run.returncode == 1
            and "AssertionError: " + name + " isolation" in run.stdout
        ), run.stdout
        print(name, "filter removed, rejected", run.returncode)
