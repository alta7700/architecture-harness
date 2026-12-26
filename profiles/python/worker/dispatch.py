"""Instrument the locked asyncpg client inside the disposable application process."""

import asyncio
import json
import sys
from dataclasses import asdict
from datetime import datetime
from pathlib import Path

import asyncpg


class Staged(Exception):
    pass


def encode(value):
    if isinstance(value, datetime):
        return value.isoformat()
    raise TypeError(type(value).__name__)


def site(root):
    frame = sys._getframe(2)
    while frame:
        path = Path(frame.f_code.co_filename)
        if path.is_relative_to(root) and not frame.f_code.co_qualname.startswith("Statements."):
            return {
                "path": str(path.relative_to(root)),
                "line": frame.f_lineno,
                "function": frame.f_code.co_qualname,
            }
        frame = frame.f_back
    return None


async def run(root, dsn, requests):
    sys.path.insert(0, str(root))
    from library.modules.lending.application.issue import Request
    from library.modules.lending.infrastructure.postgres import unit_of_work
    from library.modules.lending.public import lending
    from library.shared.postgres import database

    tasks, events, calls = {}, [], []

    def task():
        current = asyncio.current_task()
        return tasks.setdefault(current, len(tasks) + 1)

    def intercept(method):
        original = getattr(asyncpg.Connection, method)

        async def capture(connection, sql, *args, **kwargs):
            event = {
                "seq": len(events),
                "pid": connection.get_server_pid(),
                "task": task(),
                "call": len(calls) - 1,
                "method": method,
                "sql": sql,
                "args": args,
                "site": site(root),
            }
            events.append(event)
            result = await original(connection, sql, *args, **kwargs)
            event["result"] = dict(result) if isinstance(result, asyncpg.Record) else result
            if sql.startswith("INSERT INTO lending.outbox"):
                raise Staged
            return result

        setattr(asyncpg.Connection, method, capture)

    intercept("execute")
    intercept("fetchrow")
    async with database(dsn) as pool:
        handle = lending(unit_of_work(pool))

        async def invoke(values):
            request = Request(**values)
            calls.append({"task": task(), "request": asdict(request)})
            try:
                await handle(request)
            except Staged:
                calls[-1]["fault"] = "after-outbox"

        for values in requests:
            await asyncio.create_task(invoke(values))
    return {"calls": calls, "events": events, "asyncpg": asyncpg.__version__}


if __name__ == "__main__":
    print(json.dumps(asyncio.run(run(Path.cwd(), **json.load(sys.stdin))), default=encode))
