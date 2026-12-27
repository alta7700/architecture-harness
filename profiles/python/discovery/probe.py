"""Use the pinned synthetic database only. Never run candidate scripts or migrations."""

import json
import os
import secrets
import socket
import subprocess
import sys
import time
import tempfile
from contextlib import contextmanager
from http.client import HTTPConnection
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "python/worker"))
from trial import command
from precision import exercise

RETURN = os.environ.get("RETURN_TRIAL") == "1"
PLAN = json.loads((HERE / "returns.json").read_text())["transition"]

INTENT = json.loads((HERE / "intent.json").read_text())
SERVICE = os.environ.get("SERVICE") == "1"


@contextmanager
def database():
    port = int(os.environ["AH_DISCOVERY_PORT"])
    admin = os.environ["AH_DISCOVERY_PASSWORD"]
    secret = secrets.token_hex(24)
    user = os.environ.get("AH_DISCOVERY_USER", "postgres")
    name = "probe_" + secrets.token_hex(10)
    env = {
        "PATH": os.environ["PATH"],
        "PGUSER": user,
        "PGPASSWORD": admin,
        "PGPORT": str(port),
        "PGHOST": "127.0.0.1",
        "PGDATABASE": name,
    }
    command("createdb", name, env=env)
    try:
        address = f"127.0.0.1:{port}/{name}?sslmode=disable"
        command(
            "dbmate",
            "migrate",
            "--strict",
            cwd=Path.cwd(),
            env=dict(
                env,
                DATABASE_URL=f"postgresql://{user}:{admin}@{address}",
                DBMATE_NO_DUMP_SCHEMA="true",
            ),
        )
        command(
            "psql",
            "-X",
            "-v",
            "ON_ERROR_STOP=1",
            env=env,
            stdin=Path("db/seed.sql").read_text()
            + f"""
CREATE ROLE {name} LOGIN PASSWORD '{secret}';
GRANT USAGE ON SCHEMA lending TO {name};
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA lending TO {name};
{f"REVOKE SELECT, UPDATE ON lending.outbox FROM {name};" if SERVICE else ""}
{f"GRANT USAGE ON SCHEMA catalog TO {name}; GRANT SELECT ON ALL TABLES IN SCHEMA catalog TO {name};" if SERVICE else ""}
""",
        )
        yield port, f"postgresql://{name}:{secret}@{address}", env
    finally:
        command("dropdb", "--force", name, env=env)


def request(port, method, path):
    conn = HTTPConnection("127.0.0.1", port, timeout=8)
    try:
        headers = {
            "Content-Type": "application/json",
            "Authorization": "Bearer sample-a",
            "Idempotency-Key": "discovery",
        }
        conn.request(
            method,
            path,
            '{"copy_id":"book"}'
            if method == "POST" and not path.endswith("/return")
            else None,
            headers,
        )
        response = conn.getresponse()
        return {
            "operation": method + " " + path,
            "status": response.status,
            "body": json.loads(response.read()),
        }
    finally:
        conn.close()


def probe(db, dsn, env):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        policy = f"""(version 1)
(allow default)
(deny network*)
(allow network-outbound (remote ip "localhost:{db}"))
(allow network-inbound (local ip "localhost:{port}"))
(deny file-write*)
(deny file-read* (subpath "/Users"))
(allow file-read* (subpath "{HERE.parent}") (subpath "{Path.cwd()}"))
(deny process-fork)
(deny signal)
"""
        with (
            tempfile.TemporaryFile() as log,
            subprocess.Popen(
                [
                    "sandbox-exec",
                    "-p",
                    policy,
                    sys.executable,
                    "-IB",
                    HERE / "server.py",
                    str(sock.fileno()),
                    "library",
                ],
                cwd="src",
                pass_fds=(sock.fileno(),),
                stdout=log,
                env={
                    "DATABASE_URL": dsn,
                    "LIBRARY_PREVIEW": os.environ["LIBRARY_PREVIEW"],
                },
            ) as child,
        ):
            try:
                for _ in range(200):
                    if child.poll() is not None:
                        raise ValueError("server stopped before export")
                    try:
                        export = request(port, "GET", "/openapi.json")
                        break
                    except ConnectionRefusedError:
                        time.sleep(0.05)
                else:
                    raise ValueError("server startup timeout")
                result = request(port, *INTENT["issue"]["operation"].split())
                listing = (
                    request(port, *INTENT["list"]["operation"].split())
                    if SERVICE
                    else None
                )
                try:
                    capture = json.loads(
                        command(
                            "sandbox-exec",
                            "-p",
                            f'(version 1)(allow default)(deny file-write*)(deny network*)(allow network-outbound (remote ip "localhost:{port}"))',
                            os.environ["NODE_BINARY"],
                            HERE / "invoke.cjs",
                            str(port),
                            "returns"
                            if RETURN
                            else "service"
                            if SERVICE
                            else "consumer",
                            env={"PATH": os.environ["PATH"]},
                        )
                    )
                except (subprocess.SubprocessError, ValueError):
                    capture = {}
                extra = {}
                if RETURN:
                    operation = PLAN["intent"]["return"]["operation"]
                    direct = request(
                        port,
                        *operation.replace(
                            "{loanId}", str(result["body"]["loan_id"])
                        ).split(),
                    )
                    for _ in range(200):
                        limit = os.fstat(log.fileno()).st_size
                        if os.pread(log.fileno(), limit, 0).count(b"\n") == 7:
                            break
                        time.sleep(0.01)
                    else:
                        raise ValueError("incomplete server trace")
                    extra = {
                        "return": capture.get("return"),
                        "direct": direct,
                        "precision": exercise(port, env, log),
                    }
                else:
                    limit = None
            finally:
                child.terminate()
                try:
                    child.communicate(timeout=5)
                    log.seek(0)
                    stdout = log.read(limit)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait()
                    raise
    traces = list(map(json.loads, stdout.splitlines()))
    if [r["operation"] for r in traces[:2]] != [
        export["operation"],
        result["operation"],
    ]:
        raise ValueError("missing or ambiguous server trace")
    return {
        **extra,
        "export": export,
        "response": result,
        **({"listing": listing, "list": capture.get("list")} if SERVICE else {}),
        "traces": traces,
        "caller": capture.get("caller"),
        "wire": capture.get("wire"),
    }


if __name__ == "__main__":
    with database() as (port, url, env):
        print(json.dumps(probe(port, url, env)))
