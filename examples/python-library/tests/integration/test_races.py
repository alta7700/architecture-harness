import asyncio
import os

import asyncpg
import httpx
import pytest

from .contention import blocked, session_log
from .support import issue, one, service, state

REVOKE = "UPDATE lending.permissions SET eligible=false WHERE reader=$1"
COPY = "SELECT copy_id FROM lending.copies WHERE copy_id=$1 FOR UPDATE"
CLAIM = "INSERT INTO lending.attempts"
PERMISSION = "SELECT eligible FROM lending.permissions WHERE reader=$1 FOR SHARE"


async def hold_writer(
    db: asyncpg.Connection, gate: asyncpg.Connection, actor: str, key: str
) -> int:
    pid = await blocked(
        db,
        gate.get_server_pid(),
        "INSERT INTO lending.outbox",
        f"$1 = '{actor}', $2 = '{key}', $3 = 'book'",
        gate=True,
    )
    log = await session_log(pid)
    assert CLAIM in log and COPY in log and PERMISSION in log
    return pid


@pytest.mark.parametrize("first", [0, 1])
@pytest.mark.parametrize("duplicate", [False, True])
async def test_competing_requests(
    db: asyncpg.Connection, client: httpx.AsyncClient, first: int, duplicate: bool
) -> None:
    sessions = "SELECT pid FROM pg_stat_activity WHERE application_name='library'"
    primary = await db.fetchval(sessions)
    async with service() as peer:
        secondary = await db.fetchval(sessions + " AND pid <> $1", primary)
        pids = [primary, secondary]
        clients = [client, peer]
        actors = ["ada", "ada" if duplicate else "ben"]
        keys = ["k", "k" if duplicate else "another"]
        second = 1 - first
        gate = await asyncpg.connect(os.environ["DATABASE_URL"])
        try:
            async with gate.transaction():
                await gate.fetchval("SELECT pg_current_xact_id()")
                await gate.execute("LOCK TABLE lending.outbox IN SHARE MODE")
                winner = asyncio.create_task(issue(clients[first], actors[first][0], keys[first]))
                holder = await hold_writer(db, gate, actors[first], keys[first])
                follower = asyncio.create_task(
                    issue(clients[second], actors[second][0], keys[second])
                )
                statement = CLAIM if duplicate else COPY
                target = "$1 = 'ada', $2 = 'k', $3 = 'book'" if duplicate else "$1 = 'book'"
                waiter = await blocked(db, holder, statement, target)
                assert (holder, waiter) == (pids[first], pids[second])
                log = await session_log(waiter)
                assert f"$1 = '{actors[second]}', $2 = '{keys[second]}', $3 = 'book'" in log
                assert not winner.done() and not follower.done()
                assert await state(db) == [[], [], []]
            original, other = await asyncio.gather(winner, follower)
        finally:
            await gate.close()
        await one(db, original, actors[first], keys[first])
        if duplicate:
            assert other.status_code == 201 and other.json() == original.json()
        else:
            assert other.status_code == 409 and other.json() == {"detail": "unavailable"}


@pytest.mark.parametrize("revoke_first", [True, False])
async def test_permission(
    db: asyncpg.Connection, client: httpx.AsyncClient, revoke_first: bool
) -> None:
    gate = await asyncpg.connect(os.environ["DATABASE_URL"])
    revoker = await asyncpg.connect(os.environ["DATABASE_URL"])
    try:
        if revoke_first:
            async with revoker.transaction():
                await revoker.execute(REVOKE, "ada")
                request = asyncio.create_task(issue(client))
                await blocked(db, revoker.get_server_pid(), PERMISSION, "$1 = 'ada'")
            response = await request
            assert response.status_code == 403 and response.json() == {"detail": "ineligible"}
            assert await state(db) == [[], [], []]
        else:
            async with gate.transaction():
                await gate.fetchval("SELECT pg_current_xact_id()")
                await gate.execute("LOCK TABLE lending.outbox IN SHARE MODE")
                request = asyncio.create_task(issue(client))
                holder = await hold_writer(db, gate, "ada", "k")
                revoke = asyncio.create_task(revoker.execute(REVOKE, "ada"))
                assert await blocked(db, holder, REVOKE, "$1 = 'ada'") == revoker.get_server_pid()
            assert await revoke == "UPDATE 1"
            await one(db, await request)
        assert (
            await db.fetchval("SELECT eligible FROM lending.permissions WHERE reader='ada'")
            is False
        )
        assert (
            await db.fetchval("SELECT eligible FROM lending.permissions WHERE reader='ben'") is True
        )
    finally:
        await gate.close()
        await revoker.close()
