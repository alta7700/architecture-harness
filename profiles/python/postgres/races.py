"""Observe one exact transaction lock from a third session while both parties are live."""

import asyncio
import time

import asyncpg
from reconcile import parameters, require, session
from scenarios import REVOKE, observe
from wire import request, service

RACES = {
    f"{kind}-{side}": (kind, side)
    for kind in ("copy", "key", "permission")
    for side in (0, 1)
}
WAIT = """SELECT w.pid AS waiter,h.pid AS holder,w.query,w.wait_event,w.backend_xid::text AS waiting_xid,
 h.backend_xid::text AS blocking_xid,l.transactionid::text AS target,array_to_json(pg_blocking_pids(w.pid))::text AS blockers,
 w.datid::integer AS database,h.query AS last_query,h.state AS holder_state
 FROM pg_stat_activity w JOIN pg_stat_activity h ON h.pid=ANY(pg_blocking_pids(w.pid))
 JOIN pg_locks l ON l.pid=w.pid AND NOT l.granted
 WHERE w.wait_event_type='Lock' AND w.datname=current_database() AND h.datid=w.datid"""


async def contention(db, raw):
    monitor = await asyncpg.connect(db.url("runner"))
    try:
        raw["monitor"] = monitor.get_server_pid()
        async with asyncio.timeout(9):
            while True:
                rows = await monitor.fetch(WAIT)
                if rows:
                    require(len(rows) == 1, "ambiguous contention")
                    raw["wait"] = dict(rows[0], observed=time.monotonic_ns())
                    raw["pending"] = observe(db)
                    return
                await asyncio.sleep(0.03)
    finally:
        await monitor.close()


def actors(kind):
    return [request(), request() if kind == "key" else request("ben", "other")]


async def race(db, raw):
    kind, first = RACES[raw["name"]]
    if kind != "permission":
        a, b = actors(kind)
        gates = [asyncio.Event(), asyncio.Event()]
        async with (
            service(db, a, "hold" if first == 0 else "normal", gates[0]) as left,
            service(db, b, "hold" if first == 1 else "normal", gates[1]) as right,
        ):
            raw["calls"] = [left[2], right[2]]
            gates[first].set()
            leader = (left, right)[first][0]
            await leader.hold.wait()
            gates[1 - first].set()
            await contention(db, raw)
            require(not left[1].done() and not right[1].done(), "sequential HTTP")
            leader.release.set()
            await asyncio.gather(left[1], right[1])
        return
    revoker = await asyncpg.connect(db.url("runner"))
    raw["revoker"] = revoker.get_server_pid()
    try:
        await revoker.execute("BEGIN;")
        if first == 1:
            await revoker.execute(REVOKE, "ada")
        async with service(db, request(), "normal" if first else "hold") as (
            relay,
            task,
            item,
        ):
            raw["calls"].append(item)
            if not first:
                await relay.hold.wait()
                update = asyncio.create_task(revoker.execute(REVOKE, "ada"))
            await contention(db, raw)
            require(not task.done(), "permission already resolved")
            relay.release.set()
            if not first:
                await update
            raw["revocation"] = time.monotonic_ns()
            await revoker.execute("COMMIT;")
            await task
    finally:
        await revoker.close()


def verify_wait(raw, groups, seen, holder, waiter, statement, action):
    pid = raw["monitor"]
    monitor = session(groups[pid], "runner")
    require(
        pid not in seen and monitor and all(s == WAIT for s, *_ in monitor),
        "unverified monitor",
    )
    seen.add(pid)
    wait = raw["wait"]
    require(
        wait["wait_event"] == "transactionid"
        and str(wait["database"]) == raw["database"]["oid"]
        and wait["holder"] == holder["pid"] != wait["waiter"] == waiter["pid"]
        and wait["blockers"] == str([holder["pid"]])
        and wait["target"] == wait["blocking_xid"] == str(holder["xid"])
        and wait["waiting_xid"] in (None, str(waiter["xid"]))
        and wait["holder_state"] == "idle in transaction"
        and wait["last_query"]
        == (holder["event"]["sql"] if "event" in holder else REVOKE)
        and wait["query"] == statement["sql"],
        "unrelated blocker or statement",
    )
    require(
        wait["observed"] < raw["pending"]["observed"] < holder["released"]
        and raw["pending"]["snapshot"] == f"{holder['xid']}:{holder['xid']}:"
        and holder["xid"] != waiter["xid"],
        "no overlap",
    )
    records = groups[waiter["pid"]]
    matches = [
        r
        for r in records
        if r["message"].endswith(": " + statement["sql"])
        and r.get("detail") == parameters(statement["args"])
    ]
    require(len(matches) == 1, "ambiguous waiting row")
    raw["contention"] = {
        "fact": action,
        "binds": statement["args"],
        "line": matches[0]["line_num"],
        "holder": holder["session"],
        "waiter": waiter["session"],
        "xid": holder["xid"],
    }


def revocation(raw, groups, seen):
    pid = raw["revoker"]
    records = session(groups[pid], "runner")
    require(
        pid not in seen
        and [s for s, *_ in records] == ["BEGIN;", REVOKE, "COMMIT;"]
        and records[1][1]["detail"] == parameters(["ada"])
        and records[1][2]["txid"] == records[2][1]["txid"] > 0
        and records[1][1]["vxid"] == records[2][1]["vxid"],
        "revocation session",
    )
    seen.add(pid)
    return {
        "pid": pid,
        "xid": records[2][1]["txid"],
        "session": records[0][1]["session_id"],
        "released": raw["revocation"],
    }
