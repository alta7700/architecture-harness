"""Keep database confirmation and HTTP delivery independent."""

import time

import asyncpg
from races import contention
from reconcile import require
from scenarios import REVOKE, observe
from wire import call, request, service

RECOVERY = ("ack", "http", "late", "abort")


async def recover(db, raw):
    mode = raw["name"]
    if mode in ("ack", "http"):
        raw["calls"].append(await call(db, request(), mode))
        raw["initial"] = observe(db)
        revoker = await asyncpg.connect(db.url("runner"))
        raw["revoker"] = revoker.get_server_pid()
        try:
            await revoker.execute("BEGIN;")
            await revoker.execute(REVOKE, "ada")
            raw["revocation"] = time.monotonic_ns()
            await revoker.execute("COMMIT;")
        finally:
            await revoker.close()
        raw["restart"] = observe(db)
        raw["calls"].append(await call(db, request()))
        raw["calls"].append(await call(db, request(copy="other")))
        return
    async with service(db, request(), mode) as (relay, task, first):
        await relay.hold.wait()
        await task
        raw["initial"] = observe(db)
        async with service(db, request()) as (_, retry, second):
            await contention(db, raw)
            require(not retry.done(), "retry did not wait")
            relay.release.set()
            await retry
            raw["calls"] = [first, second]
