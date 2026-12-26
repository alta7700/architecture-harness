import asyncio
import os
import socket
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime

import asyncpg
import httpx


@asynccontextmanager
async def service(dsn: str | None = None) -> AsyncIterator[httpx.AsyncClient]:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{sock.getsockname()[1]}"
        proc = await asyncio.create_subprocess_exec(
            sys.executable,
            "-m",
            "uvicorn",
            "library.app.bootstrap.server:create_app",
            "--factory",
            "--app-dir",
            "src",
            "--fd",
            str(sock.fileno()),
            "--log-level",
            "warning",
            pass_fds=(sock.fileno(),),
            env={**os.environ, "DATABASE_URL": dsn or os.environ["DATABASE_URL"]},
        )
        try:
            async with httpx.AsyncClient(base_url=url, trust_env=False, timeout=15) as client:
                async with asyncio.timeout(12):
                    while proc.returncode is None:
                        try:
                            if (await client.get("/openapi.json")).status_code == 200:
                                break
                        except httpx.ConnectError:
                            pass
                        await asyncio.sleep(0.02)
                    else:
                        raise RuntimeError("server failed to start")
                yield client
        finally:
            if proc.returncode is None:
                proc.terminate()
                try:
                    await asyncio.wait_for(proc.wait(), 5)
                except TimeoutError:
                    proc.kill()
                    await proc.wait()
                    raise


async def issue(
    client: httpx.AsyncClient,
    actor: str = "a",
    key: str = "k",
    copy: str = "book",
    spoof: str | None = None,
) -> httpx.Response:
    headers = {"Idempotency-Key": key}
    if actor:
        headers["Authorization"] = "Bearer sample-" + actor
    body = {"copy_id": copy}
    if spoof:
        body["reader"] = spoof
    return await client.post("/loans", headers=headers, json=body)


async def state(db: asyncpg.Connection) -> list[list[dict[str, object]]]:
    async with db.transaction(isolation="repeatable_read", readonly=True):
        return [
            [dict(row) for row in await db.fetch(f"SELECT * FROM lending.{name} ORDER BY 1,2")]
            for name in ("loans", "attempts", "outbox")
        ]


async def one(
    db: asyncpg.Connection,
    response: httpx.Response,
    reader: str = "ada",
    key: str = "k",
    copy: str = "book",
) -> None:
    assert response.status_code == 201, response.text
    value = response.json()
    assert type(value["loan_id"]) is int and value["loan_id"] > 0
    receipt = {
        "loan_id": value["loan_id"],
        "reader": reader,
        "copy_id": copy,
        "issued_at": datetime.fromisoformat(value["issued_at"]),
    }
    assert set(value) == set(receipt)
    assert (value["reader"], value["copy_id"]) == (reader, copy)
    attempt = dict(**receipt, operation="issue", request_key=key)
    assert await state(db) == [
        [{**receipt, "returned_at": None}],
        [attempt],
        [{**attempt, "kind": "LoanIssued"}],
    ]
