"""Exercise known-violation identity and baseline writes with dependency-cruiser."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path


def main(binary):
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        src = root / "src"
        src.mkdir()
        (root / "rules.cjs").write_text("""
module.exports = {
  forbidden: [{ name: 'no-storage', severity: 'error',
    from: {path: '^src/(a|b|c)[.]mjs$'}, to: {path: '^src/storage[.]mjs$'} }]
};
""")
        (src / "storage.mjs").write_text("export const store = 1;\n")

        def mutate(importers):
            for name in "abc":
                statement = "import './storage.mjs';" if name in importers else "export {};"
                (src / f"{name}.mjs").write_text(statement + "\n")

        def run(label, expected, *args):
            result = subprocess.run(
                [binary, "src", "-c", "rules.cjs", *args], cwd=root,
                capture_output=True, text=True,
            )
            print(f"{label}: exit={result.returncode}")
            if result.returncode != expected:
                raise RuntimeError(result.stdout + result.stderr)
            return result.stdout

        def expect_baseline(importers):
            rows = json.loads((root / "baseline.json").read_text())
            expected = {(f"src/{name}.mjs", "src/storage.mjs", "no-storage") for name in importers}
            actual = {(row["from"], row["to"], row["rule"]["name"]) for row in rows}
            assert actual == expected, actual

        check = ["--ignore-known", "baseline.json", "--output-type", "err"]
        write = ["--baseline", "baseline.json"]
        mutate("ab")
        run("initial snapshot", 0, *write)
        expect_baseline("ab")
        run("known pair", 0, *check)
        mutate("c")
        output = run("two removed, one new", 1, *check)
        assert "src/c.mjs" in output and "no-storage" in output
        run("shrink", 0, *write, "--baseline-mode", "shrink-only")
        expect_baseline("")
        run("after shrink", 1, *check)
        run("same-user full rewrite", 0, *write)
        expect_baseline("c")
        run("after rewrite", 0, *check)


if __name__ == "__main__":
    main(sys.argv[1])
