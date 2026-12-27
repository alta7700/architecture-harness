"""One sandboxed HTTP invocation. No observer, administrator or log access."""

import asyncio
import json
import os
import socket
import sys
import time
from datetime import datetime
from pathlib import Path

import asyncpg
import uvicorn

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "python/worker"))
from dispatch import encode, site

ROOT = Path.cwd()
sys.path.insert(0, str(ROOT))
from library.shared import postgres as shared

fault = sys.argv[2]
trace = {"events": [], "phase": [], "expiry": {}}
tasks = {}
retained = None
stage = "outside"


def task():
    return tasks.setdefault(asyncio.current_task(), len(tasks) + 1)


def phase(name):
    global stage
    stage = name
    trace["phase"].append([name, time.monotonic_ns(), task()])


class Injected(Exception):
    pass


async def challenge(when):
    if not retained:
        return
    try:
        await retained.row("SELECT 1 AS escaped")
    except RuntimeError as err:
        trace["expiry"][when] = str(err)
    except asyncpg.InterfaceError as err:
        trace["expiry"][when] = type(err).__name__
    else:
        trace["expiry"][when] = "accepted"


def intercept(method):
    original = getattr(asyncpg.Connection, method)

    async def capture(connection, sql, *args, **kwargs):
        if sql == "COMMIT;" and stage == "policy":
            await challenge("completion")
        event = {
            "seq": len(trace["events"]),
            "pid": connection.get_server_pid(),
            "task": task(),
            "stage": stage,
            "method": method,
            "sql": sql,
            "args": args,
            "site": site(ROOT),
            "start": time.monotonic_ns(),
        }
        trace["events"].append(event)
        try:
            result = await original(connection, sql, *args, **kwargs)
        except BaseException as error:
            event["error"] = type(error).__name__
            raise
        event.update(
            result=[dict(r) for r in result]
            if isinstance(result, list)
            else dict(result)
            if isinstance(result, asyncpg.Record)
            else result,
            done=time.monotonic_ns(),
        )
        if fault == "responder" and method == "fetchval":
            # A test-only dependency reached over a pipe, with the DB transaction live.
            print(
                json.dumps({"pid": event["pid"], "task": task(), "request": "label"}),
                flush=True,
            )
            trace["reply"] = sys.stdin.readline().strip()
        if stage == "work":
            for prefix, label in [
                ("INSERT INTO lending.attempts", "claim"),
                ("INSERT INTO lending.loans", "loan"),
                ("UPDATE lending.loans", "loan"),
                ("UPDATE lending.attempts", "complete"),
                ("INSERT INTO lending.outbox", "event"),
            ]:
                if sql.startswith(prefix) and fault == label:
                    trace["injected"] = label
                    raise Injected
            if fault == "cancel" and sql.startswith("INSERT INTO lending.attempts"):
                await asyncio.create_task(challenge("sibling"))
                trace["injected"] = "cancel"
                asyncio.current_task().cancel()
                await asyncio.sleep(0)
        return result

    setattr(asyncpg.Connection, method, capture)


original_transact = shared.transact


async def observed(pool, bind, work, commit, uncertain):
    def keep(sql):
        global retained
        retained = sql
        return bind(sql)

    async def callback(ports):
        phase("work")
        try:
            return await work(ports)
        finally:
            phase("settled")

    def policy(result):
        phase("policy")
        # The completion callback is synchronous. Inspect the same live guard
        # before any application completion policy can run.
        try:
            retained._check()
        except RuntimeError as err:
            trace["expiry"]["policy"] = str(err)
        else:
            trace["expiry"]["policy"] = "accepted"
        if fault == "policy":
            trace["injected"] = fault
            raise Injected
        trace["accepted"] = commit(result)
        return trace["accepted"]

    phase("acquire")
    try:
        return await original_transact(pool, keep, callback, policy, uncertain)
    finally:
        phase("released")
        trace.update(size=pool.get_size(), idle=pool.get_idle_size())
        await challenge("released")


async def serve():
    if len(sys.argv) > 3:
        from library.modules.lending.domain.activity import active

        trace["activity"] = [
            active(datetime.fromisoformat(v) if v else None)
            for v in json.loads(sys.argv[3])
        ]
    for name in ("execute", "fetchrow", "fetch", "fetchval"):
        intercept(name)
    shared.transact = observed
    from library.app.bootstrap.server import create_app

    app = create_app()

    async def traced(scope, receive, send):
        if scope["type"] != "http":
            return await app(scope, receive, send)
        trace.update(
            task=task(),
            operation=scope["method"] + " " + scope["path"],
            process=os.getpid(),
        )

        async def sending(message):
            if message["type"] == "http.response.start":
                trace["response"] = time.monotonic_ns()
            await send(message)

        try:
            await app(scope, receive, sending)
        except BaseException as err:
            trace["exception"] = type(err).__name__
            raise
        finally:
            print(json.dumps(trace, default=encode), flush=True)

    config = uvicorn.Config(
        traced, interface="asgi3", lifespan="on", log_level="critical"
    )
    await uvicorn.Server(config).serve(sockets=[socket.socket(fileno=int(sys.argv[1]))])


asyncio.run(serve())
