import asyncio
from collections.abc import Awaitable, Callable
from contextlib import suppress

import asyncpg
from asyncpg.pool import PoolConnectionProxy


def database(dsn: str) -> asyncpg.Pool:
    return asyncpg.create_pool(
        dsn,
        min_size=1,
        max_size=6,
        server_settings={"application_name": "library", "timezone": "UTC"},
    )


class Statements:
    """Only the task running the callback may issue statements."""

    def __init__(self, connection: PoolConnectionProxy[asyncpg.Record]) -> None:
        self._connection = connection
        self._owner = asyncio.current_task()

    def expire(self) -> None:
        self._owner = None

    def _check(self) -> None:
        if self._owner is None or self._owner is not asyncio.current_task():
            raise RuntimeError("outside transaction scope")

    async def row(self, sql: str, *args: object) -> asyncpg.Record | None:
        self._check()
        return await self._connection.fetchrow(sql, *args)

    async def execute(self, sql: str, *args: object) -> str:
        self._check()
        return await self._connection.execute(sql, *args)


async def transact[Ports, Result](
    pool: asyncpg.Pool,
    bind: Callable[[Statements], Ports],
    work: Callable[[Ports], Awaitable[Result]],
    commit: Callable[[Result], bool],
    uncertain: type[Exception],
) -> Result:
    async with pool.acquire() as connection:
        transaction = connection.transaction(isolation="read_committed")
        await transaction.start()
        scope = Statements(connection)
        try:
            try:
                result = await work(bind(scope))
            finally:
                scope.expire()
            accepted = commit(result)
        except BaseException:
            await transaction.rollback()
            raise
        if not accepted:
            await transaction.rollback()
            return result
        try:
            await transaction.commit()
        except BaseException as error:
            # A lost transport can detach the pool proxy before commit raises.
            with suppress(asyncpg.InterfaceError):
                connection.terminate()
            if isinstance(error, Exception):
                raise uncertain from error
            raise
        return result
