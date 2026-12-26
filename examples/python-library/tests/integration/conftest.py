import asyncio
import os
from collections.abc import AsyncIterator
from pathlib import Path

import asyncpg
import httpx
import pytest

from .support import service


@pytest.fixture
async def db() -> AsyncIterator[asyncpg.Connection]:
    log = Path(os.environ["LIBRARY_LOG"])
    connection = await asyncpg.connect(os.environ["DATABASE_URL"])
    try:
        # Refuse destructive fixture reset outside the wrapper's private cluster.
        actual = Path(await connection.fetchval("SHOW data_directory"))
        if not await asyncio.to_thread(actual.samefile, log.parent / "data"):
            raise RuntimeError("foreign PostgreSQL cluster")
        if await connection.fetchval("SELECT current_database()") != "library_test":
            raise RuntimeError("foreign database")
        assert await connection.fetchval("SHOW server_version_num") == "180003"
        await connection.execute("""TRUNCATE lending.permissions, lending.copies, lending.loans,
                                      lending.attempts, lending.outbox RESTART IDENTITY""")
        await connection.execute(await asyncio.to_thread(Path("db/seed.sql").read_text))
        yield connection
    finally:
        await connection.close()


@pytest.fixture
async def client(db: asyncpg.Connection) -> AsyncIterator[httpx.AsyncClient]:
    async with service() as api:
        yield api
