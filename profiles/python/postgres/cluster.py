"""A private loopback PostgreSQL instance with server-owned JSON logs."""

import hashlib
import json
import os
import secrets
import socket
import subprocess
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path

from trial import command


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


class Database:
    def __init__(self, work):
        self.work = work
        self.data = work / "data"
        self.log = self.data / "log/proof.json"
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        self.secrets = {
            k: secrets.token_hex(24) for k in ("runner", "borrower", "witness")
        }
        password = work / "secret"
        password.write_text(self.secrets["runner"])
        command(
            "initdb",
            "-D",
            self.data,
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
        self.configure(f"""
port = {self.port}
listen_addresses = '127.0.0.1'
unix_socket_directories = ''
timezone = 'UTC'
log_timezone = 'UTC'
autovacuum = off
""")
        self.name = "postgres"
        self.start()
        try:
            self.query(f"""
CREATE ROLE borrower LOGIN PASSWORD '{self.secrets["borrower"]}';
CREATE ROLE witness LOGIN PASSWORD '{self.secrets["witness"]}';
ALTER ROLE witness SET default_transaction_read_only = on;
ALTER ROLE borrower SET search_path = pg_catalog, lending, public;
""")
        finally:
            self.stop()
        self.configure("""
logging_collector = on
log_destination = 'jsonlog'
log_filename = 'proof.log'
log_rotation_age = 0
log_rotation_size = 0
log_statement = 'all'
log_duration = on
log_connections = 'all'
log_disconnections = on
""")

    def configure(self, text):
        with (self.data / "postgresql.conf").open("a") as config:
            config.write(text)

    def start(self):
        try:
            command("pg_ctl", "-D", self.data, "-l", self.work / "boot", "-w", "start")
        except subprocess.CalledProcessError as err:
            raise ValueError((self.work / "boot").read_text() + err.stderr) from err

    def stop(self):
        command("pg_ctl", "-D", self.data, "-m", "fast", "-w", "stop")

    def url(self, role, port=None):
        return f"postgresql://{role}:{self.secrets[role]}@127.0.0.1:{port or self.port}/{self.name}?sslmode=disable"

    def env(self, role):
        return {
            "PATH": os.environ["PATH"],
            "PGUSER": role,
            "PGPASSWORD": self.secrets[role],
            "PGHOST": "127.0.0.1",
            "PGPORT": str(self.port),
            "PGDATABASE": self.name,
        }

    def create(self, name):
        command("createdb", name, env=self.env("runner"))
        self.name = name

    def query(self, sql, role="runner"):
        return command(
            "psql", "-XAtqw", "-v", "ON_ERROR_STOP=1", env=self.env(role), stdin=sql
        ).strip()

    def records(self, offset, last=None):
        for _ in range(200):
            with self.log.open("rb") as f:
                f.seek(offset)
                text = f.read().decode()
            if any(key in text for key in self.secrets.values()):
                raise ValueError("credential in server stream")
            if text.endswith("\n"):
                rows = [json.loads(line) for line in text.splitlines()]
                clients = {
                    r["session_id"]
                    for r in rows
                    if r.get("backend_type") == "client backend"
                    or r["message"].startswith("connection received:")
                }
                result = [r for r in rows if r["session_id"] in clients]
                if (
                    result
                    and result[-1]["message"].startswith("disconnection:")
                    and (last is None or last == result[-1]["pid"])
                ):
                    return result
            time.sleep(0.01)
        raise ValueError("missing server disconnect")

    def migrate(self, root):
        offset = self.log.stat().st_size
        run = subprocess.run(
            ["dbmate", "migrate", "--strict"],
            check=False,
            env=dict(
                self.env("runner"),
                DATABASE_URL=self.url("runner"),
                DBMATE_NO_DUMP_SCHEMA="true",
            ),
            cwd=root,
            text=True,
            capture_output=True,
            timeout=20,
        )
        return {
            "stdout": run.stdout,
            "status": run.returncode,
            "server": self.records(offset),
        }


@contextmanager
def cluster():
    with tempfile.TemporaryDirectory(dir="/private/tmp") as tmp:
        db = Database(Path(tmp))
        db.start()
        try:
            yield db
        finally:
            db.stop()
