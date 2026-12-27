"""Run the two legacy sources and independent decimal inputs against adjacent loans."""

import json
import os
import subprocess
from pathlib import Path

from trial import command

HERE = Path(__file__).resolve().parent
IDS = [
    "9007199254740991",
    "9007199254740992",
    "9007199254740993",
    "9223372036854775807",
]
CASES = [(source, value) for source in ("issue", "list", "string") for value in IDS] + [
    ("invalid", "0"),
    ("invalid", "-1"),
    ("invalid", "1.5"),
    ("string", "9223372036854775808"),
]


def exercise(port, env, trace):
    def sql(text):
        return command("psql", "-XAtq", "-v", "ON_ERROR_STOP=1", env=env, stdin=text)

    def snapshot():
        objects = ",".join(
            f"'{table}',(SELECT json_agg(r ORDER BY r::text) FROM lending.{table} r)"
            for table in ["loans", "attempts", "outbox", "permissions", "copies"]
        )
        rows = json.loads(
            sql(f"BEGIN READ ONLY; SELECT json_build_object({objects}); COMMIT;")
        )
        for table in ("loans", "attempts", "outbox"):
            for row in rows[table]:
                row["loan_id"] = str(row["loan_id"])
        return rows

    result = []
    for source, value in CASES:
        target = value if value in IDS else IDS[0]
        others = [n for n in IDS if n != target]
        sql(
            "TRUNCATE lending.loans,lending.attempts,lending.outbox,lending.copies RESTART IDENTITY;"
            + "INSERT INTO lending.copies VALUES ('book');"
            + "".join(
                f"""INSERT INTO lending.copies VALUES ('neighbor-{n}');
              INSERT INTO lending.loans(loan_id,reader,copy_id) OVERRIDING SYSTEM VALUE
              VALUES ({n},'ada','neighbor-{n}');"""
                for n in others
            )
            + f"ALTER TABLE lending.loans ALTER COLUMN loan_id RESTART WITH {target};"
        )
        offset = os.fstat(trace.fileno()).st_size
        with subprocess.Popen(
            [
                "sandbox-exec",
                "-p",
                f'(version 1)(allow default)(deny file-write*)(deny network*)(allow network-outbound (remote ip "localhost:{port}"))',
                os.environ["NODE_BINARY"],
                HERE / "precision.cjs",
                str(port),
                source,
                value,
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            env={"PATH": os.environ["PATH"]},
        ) as child:
            try:
                inputs = json.loads(child.stdout.readline())
                before = snapshot()
                output, _ = child.communicate(input=b"go\n", timeout=10)
                if child.returncode:
                    raise ValueError("consumer failed")
            finally:
                if child.poll() is None:
                    child.kill()
        after = snapshot()
        traces = os.pread(
            trace.fileno(), os.fstat(trace.fileno()).st_size - offset, offset
        )
        result.append(
            dict(
                source=source,
                exact=value,
                inputs=inputs,
                before=before,
                after=after,
                output=json.loads(output),
                requests=[
                    [r["operation"].split()[0], r["wirePath"]]
                    for r in map(json.loads, traces.splitlines())
                ],
            )
        )
    return result
