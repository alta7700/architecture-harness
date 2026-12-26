import asyncio
import os
from collections.abc import Callable

import asyncpg
import pytest

from library.modules.lending.application.issue import Loans, Outcome, Request, Work, issue_handler
from library.modules.lending.infrastructure.postgres import unit_of_work
from library.shared.postgres import Statements, database

from .contention import session_log
from .support import state


class Fault(Exception):
    pass


@pytest.mark.parametrize(
    "stage",
    [
        "INSERT INTO lending.attempts",
        "INSERT INTO lending.loans",
        "UPDATE lending.attempts",
        "INSERT INTO lending.outbox",
        "completion",
    ],
)
async def test_staged_failure(
    db: asyncpg.Connection, monkeypatch: pytest.MonkeyPatch, stage: str
) -> None:
    execute, row = Statements.execute, Statements.row

    async def write(scope: Statements, sql: str, *args: object) -> str:
        value = await execute(scope, sql, *args)
        if sql.startswith(stage):
            raise Fault(stage)
        return value

    async def returning(scope: Statements, sql: str, *args: object) -> asyncpg.Record | None:
        record = await row(scope, sql, *args)
        if sql.startswith(stage):
            assert record is not None
            raise Fault(stage)
        return record

    monkeypatch.setattr(Statements, "execute", write)
    monkeypatch.setattr(Statements, "row", returning)
    async with database(os.environ["DATABASE_URL"]) as pool:
        run = unit_of_work(pool)
        async with pool.acquire() as connection:
            pid = connection.get_server_pid()

        async def inject(work: Work, commit: Callable[[Outcome], bool]) -> Outcome:
            def complete(result: Outcome) -> bool:
                if stage == "completion":
                    assert commit(result)
                    raise Fault(stage)
                return commit(result)

            return await run(work, complete)

        with pytest.raises(Fault, match=stage):
            await issue_handler(inject)(Request("ada", "k", "book"))
        log = await session_log(pid)
        target = "INSERT INTO lending.outbox" if stage == "completion" else stage
        assert target in log and "ROLLBACK" in log.split(target)[-1]
        assert await state(db) == [[], [], []]
        assert pool.get_idle_size() == pool.get_size()


async def test_cancel_and_expiry(db: asyncpg.Connection) -> None:
    async with database(os.environ["DATABASE_URL"]) as pool:
        run = unit_of_work(pool)
        staged = asyncio.Event()
        request = Request("ada", "k", "book")
        retained: list[Loans] = []

        async def pause(loans: Loans) -> Outcome:
            retained.append(loans)
            assert await loans.claim(request)
            staged.set()
            await asyncio.Event().wait()
            raise AssertionError

        async def start() -> Outcome:
            return await run(pause, lambda result: True)

        task = asyncio.create_task(start())
        async with asyncio.timeout(5):
            await staged.wait()
            with pytest.raises(RuntimeError, match="outside transaction scope"):
                await retained[0].protect(request)
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        assert await state(db) == [[], [], []]
        assert pool.get_idle_size() == pool.get_size()
        with pytest.raises(RuntimeError, match="outside transaction scope"):
            await retained[0].claim(request)


async def test_scope_closed_before_completion(db: asyncpg.Connection) -> None:
    from library.shared.postgres import transact

    retained: list[Statements] = []

    async def work(sql: Statements) -> bool:
        retained.append(sql)
        row = await sql.row("SHOW transaction_isolation")
        assert row and row[0] == "read committed"
        return True

    def complete(result: bool) -> bool:
        with pytest.raises(RuntimeError, match="outside transaction scope"):
            retained[0]._check()
        return result

    async with database(os.environ["DATABASE_URL"]) as pool:
        assert await transact(pool, lambda sql: sql, work, complete, Fault)
        with pytest.raises(RuntimeError, match="outside transaction scope"):
            await retained[0].row("SELECT 1")
