"""Run only on synthetic data from the pinned first-loan tree."""

import hashlib
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = "library/modules/lending/infrastructure/postgres.py"
REQUESTS = [{"reader": "ada", "key": k, "copy_id": "book"} for k in ("one", "two")]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def source(project, root, variant):
    shutil.copytree(project / "src", root, ignore=shutil.ignore_patterns("__pycache__"))
    repo = root / REPO
    text = repo.read_text()
    if variant != "baseline":
        # Re-execute the identical call at a second site, including on the warm connection.
        permission = text[text.index("        permission =") : text.index("        copy =")]
        extra = ""
        if variant in ("escape", "blind"):
            method = "execute" if variant == "escape" else "fetch"
            extra = f"""
        import os
        other = await asyncpg.connect(os.environ["DATABASE_URL"])
        try:
            await other.{method}("BEGIN;")
            await other.{method}(
                "UPDATE lending.permissions SET eligible=false WHERE reader=$1", "ben"
            )
            await other.{method}("ROLLBACK;")
        finally:
            await other.close()
"""
        repo.write_text(text.replace(permission, permission + permission + extra))
    return {str(p.relative_to(root)): sha(p.read_bytes()) for p in sorted(root.rglob("*.py"))}


def command(*args, env=None, cwd=None, stdin=None):
    return subprocess.run(
        args, cwd=cwd, env=env, input=stdin, check=True, capture_output=True, text=True, timeout=40
    ).stdout


SNAPSHOT = """
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT json_build_object(
 'pid', pg_backend_pid(), 'role', current_user,
 'readonly', current_setting('transaction_read_only'),
 'snapshot', pg_current_snapshot()::text,
 'permissions', (SELECT json_agg(p ORDER BY reader) FROM lending.permissions p),
 'copies', (SELECT json_agg(c ORDER BY copy_id) FROM lending.copies c),
 'attempts', (SELECT json_agg(a) FROM lending.attempts a),
 'loans', (SELECT json_agg(l) FROM lending.loans l),
 'outbox', (SELECT json_agg(o) FROM lending.outbox o));
COMMIT;
"""


def observe(env):
    return json.loads(
        command(
            "psql",
            "-XAt",
            "-v",
            "ON_ERROR_STOP=1",
            "-q",
            env=env,
            stdin=SNAPSHOT,
        )
    )


def capture(project, variant, work):
    data = work / "pg"
    root = work / "src"
    sources = source(project, root, variant)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    admin, app, reader = (secrets.token_hex(24) for _ in range(3))
    env = {
        "PATH": os.environ["PATH"],
        "PGUSER": "runner",
        "PGPASSWORD": admin,
        "PGHOST": "127.0.0.1",
        "PGPORT": str(port),
        "PGDATABASE": "library_test",
    }
    password = work / "password"
    password.write_text(admin)
    command(
        "initdb",
        "-D",
        data,
        "-U",
        "runner",
        "--pwfile",
        password,
        "-A",
        "scram-sha-256",
        "--locale=C",
        "-E",
        "UTF8",
    )
    password.unlink()
    config = data / "postgresql.conf"
    with config.open("a") as out:
        out.write(f"""
port = {port}
listen_addresses = '127.0.0.1'
unix_socket_directories = ''
timezone = 'UTC'
log_timezone = 'UTC'
""")

    def start():
        command("pg_ctl", "-D", data, "-l", work / "boot", "-w", "start")

    def stop():
        command("pg_ctl", "-D", data, "-m", "fast", "-w", "stop")

    def url(user, secret):
        return f"postgresql://{user}:{secret}@127.0.0.1:{port}/library_test?sslmode=disable"

    start()
    try:
        command("createdb", "library_test", env=env)
        command(
            "dbmate",
            "migrate",
            "--strict",
            cwd=project,
            env=dict(env, DATABASE_URL=url("runner", admin), DBMATE_NO_DUMP_SCHEMA="true"),
        )
        command(
            "psql",
            "-X",
            "-v",
            "ON_ERROR_STOP=1",
            env=env,
            stdin=(project / "db/seed.sql").read_text()
            + f"""
CREATE ROLE borrower LOGIN PASSWORD '{app}';
CREATE ROLE witness LOGIN PASSWORD '{reader}';
GRANT USAGE ON SCHEMA lending TO borrower, witness;
GRANT SELECT ON ALL TABLES IN SCHEMA lending TO witness, borrower;
GRANT INSERT, UPDATE ON ALL TABLES IN SCHEMA lending TO borrower;
ALTER ROLE witness SET default_transaction_read_only = on;
""",
        )
    finally:
        stop()
    # A fresh postmaster separates setup, passwords and migration sessions from the trial.
    with config.open("a") as out:
        out.write("""
logging_collector = on
log_destination = 'jsonlog'
log_filename = 'trial.log'
log_rotation_age = 0
log_rotation_size = 0
log_statement = 'all'
log_duration = on
log_connections = 'all'
log_disconnections = on
""")
    start()
    try:
        observer = dict(env, PGUSER="witness", PGPASSWORD=reader)
        before = observe(observer)
        dsn = url("borrower", app)
        policy = f"""(version 1)
(allow default)
(deny network*)
(allow network-outbound (remote ip "localhost:{port}"))
(deny file-write*)
(deny file-read* (subpath "{data}") (literal "{work}/boot"))
(deny process-fork)
(deny signal)
"""
        client = json.loads(
            command(
                "sandbox-exec",
                "-p",
                policy,
                sys.executable,
                "-IB",
                HERE / "dispatch.py",
                cwd=root,
                env={"DATABASE_URL": dsn},
                stdin=json.dumps({"dsn": dsn, "requests": REQUESTS}),
            )
        )
        after = observe(observer)
    finally:
        stop()
    logs = (data / "log/trial.json").read_text()
    if any(secret in logs for secret in (admin, app, reader)):
        raise ValueError("credential in capture")
    records = list(map(json.loads, logs.splitlines()))
    sessions = {
        r["session_id"]
        for r in records
        if r["backend_type"] == "client backend" or r["message"].startswith("connection received:")
    }
    return {
        "run": str(uuid.uuid4()),
        "variant": variant,
        "sources": sources,
        "client": client,
        "before": before,
        "after": after,
        "server": [r for r in records if r.get("session_id") in sessions],
    }


def trial(project, variant):
    with tempfile.TemporaryDirectory(dir="/private/tmp") as tmp:
        return capture(project, variant, Path(tmp))
