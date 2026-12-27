import asyncio
import os
from pathlib import Path

import asyncpg


async def session_log(pid: int) -> str:
    lines = await asyncio.to_thread(Path(os.environ["LIBRARY_LOG"]).read_text)
    return "\n".join(
        line for line in lines.replace("\n\t", " ").splitlines() if line.startswith(f"[{pid}] ")
    )


async def blocked(
    db: asyncpg.Connection, holder: int, statement: str, parameters: str, *, gate: bool = False
) -> int:
    """Match the waiter, exact transaction being waited on and bound target."""
    async with asyncio.timeout(5):
        while True:
            row = await db.fetchrow(
                """
               SELECT w.pid, w.backend_xid::text AS waiter_xid,
                      h.backend_xid::text AS holder_xid, w.query,
                      w.wait_event, l.transactionid::text AS target
               FROM pg_stat_activity w
               JOIN pg_stat_activity h ON h.pid = $1 AND h.pid = ANY(pg_blocking_pids(w.pid))
               JOIN pg_locks l ON l.pid = w.pid AND NOT l.granted
               WHERE w.wait_event_type = 'Lock' AND w.datname = current_database()
               """,
                holder,
            )
            if row is not None:
                break
            await asyncio.sleep(0.01)
    assert row["pid"] != holder and row["holder_xid"] is not None
    assert row["query"].startswith(statement), dict(row)
    if gate:
        assert row["wait_event"] == "relation"
    else:
        assert row["wait_event"] == "transactionid"
        assert row["target"] == row["holder_xid"]
    waiter: int = row["pid"]
    log = await session_log(waiter)
    if gate:
        # The gate stops parsing the outbox insert. Match the earlier claim.
        assert parameters in log, log
    else:
        assert statement in log and parameters in log.split(statement)[-1], log
    print(
        f"waiter={waiter} holder={holder} xid={row['holder_xid']} "
        f"lock={row['wait_event']} sql={statement} params={parameters}"
    )
    return waiter
