"""Required HTTP actions and independent observations for the synthetic command."""

import asyncio
import json
import time
from pathlib import Path

from schema import TABLES, bind, catalog, identity
from wire import call, request

SNAPSHOT = (
    """
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT json_build_object('role',current_user,'readonly',current_setting('transaction_read_only'),
 'pid',pg_backend_pid(),'snapshot',pg_current_snapshot()::text,
 'database',(SELECT oid FROM pg_database WHERE datname=current_database()),
 'rows',json_build_object("""
    + ",".join(
        f"'{t}',(SELECT coalesce(json_agg(r ORDER BY r::text),'[]') FROM lending.{t} r)"
        for t in TABLES
    )
    + """));
COMMIT;
"""
)
REVOKE = "UPDATE lending.permissions SET eligible=false WHERE reader=$1"
FAULTS = ("claim", "loan", "complete", "event", "policy", "cancel")
BASIC = {
    "single": [(request(), 201)],
    "unauthenticated": [(request(""), 401)],
    "ineligible": [(request("cy"), 403)],
    "missing": [(request(copy="absent"), 404)],
    "success": [
        (request(), 201),
        (request(copy="other"), 409),
        (request("ben"), 409),
        (request(), 201),
    ],
    "reuse": [(request(copy="absent"), 404), (request(), 201)],
    **{k: [(request(), 500)] for k in FAULTS},
}


def observe(db):
    snap = json.loads(db.query(SNAPSHOT, "witness"))
    snap["observed"] = time.monotonic_ns()
    return snap


async def capture(db, proof, name, action):
    fresh = proof["raw"]["fresh"]
    bind(fresh["database"], identity(db))
    bind(fresh["catalog"], catalog(db))
    db.query(
        "TRUNCATE "
        + ",".join("lending." + t for t in TABLES)
        + " RESTART IDENTITY;"
        + Path("db/seed.sql").read_text()
    )
    offset = db.log.stat().st_size
    raw = {
        "name": name,
        "database": identity(db),
        "schema": proof["schema"],
        "calls": [],
        "before": observe(db),
    }
    async with asyncio.timeout(45):
        await action(db, raw)
    raw["after"] = observe(db)
    rows = db.records(offset, raw["after"]["pid"])
    # The identity query above is complete before the opening observer.
    start = next(i for i, r in enumerate(rows) if r["pid"] == raw["before"]["pid"])
    raw["server"] = rows[start:]
    bind(fresh["catalog"], catalog(db))
    return raw


async def basic(db, raw):
    name = raw["name"]
    for values, _ in BASIC[name]:
        raw["calls"].append(
            await call(db, values, name if name in FAULTS else "normal")
        )
        raw.setdefault("steps", []).append(observe(db))
