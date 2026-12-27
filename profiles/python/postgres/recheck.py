"""Reconcile a single command and read report at join against its committed tree."""

import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from compare import ERRORS, outcome, validate, stable
from trial import command

findings, gaps = [], []
try:
    report = json.load(sys.stdin)
    revision = report["input"]["headCommit"]
    with tempfile.TemporaryDirectory() as work:
        for name in command(
            "git", "ls-tree", "-r", "--name-only", revision, "--", "src", "db"
        ).splitlines():
            if not name.startswith(("src/", "db/")) or ".." in Path(name).parts:
                raise ValueError("unexpected path")
            dest = Path(work) / name
            dest.parent.mkdir(exist_ok=True, parents=True)
            dest.write_text(command("git", "show", revision + ":" + name))
        os.environ["GIT_DIR"] = command(
            "git", "rev-parse", "--absolute-git-dir"
        ).strip()
        os.chdir(work)
        verified = validate(report, findings, gaps)
except ERRORS as error:
    gaps.append(str(error))
result = outcome(findings, gaps)
if sys.argv[1:] == ["facts"] and not result["exit"]:
    result["attempts"] = stable(*verified)
print(json.dumps(result))
