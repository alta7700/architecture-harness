import asyncio
import os
import re
from datetime import datetime

import asyncpg
import pytest

from .contention import blocked, session_log
from .support import issue, one, service, state
from .wire import CommitLink


@pytest.mark.parametrize("commit", [True, False], ids=["late_commit", "confirmed_rollback"])
async def test_pending(db: asyncpg.Connection, commit: bool) -> None:
    link = CommitLink(hold=True)
    async with service() as peer, link.listen() as dsn, service(dsn) as original:
        response = await issue(original)
        assert response.status_code == 503 and response.json() == {"detail": "unconfirmed"}
        assert link.pid is not None and not link.result.done()
        assert (
            await db.fetchval("SELECT state FROM pg_stat_activity WHERE pid=$1", link.pid)
            == "idle in transaction"
        )
        log = await session_log(link.pid)
        assert "COMMIT;" not in log
        staged = re.search(
            r"\$1 = 'ada', \$2 = 'k', \$3 = '(\d+)', \$4 = 'book', \$5 = '([^']+)'",
            log.split("INSERT INTO lending.outbox")[-1],
        )
        assert staged, log
        original_id = int(staged[1])
        original_time = datetime.fromisoformat(staged[2])
        fresh = await asyncpg.connect(os.environ["DATABASE_URL"])
        try:
            assert await state(fresh) == [[], [], []]
        finally:
            await fresh.close()
        retry = asyncio.create_task(issue(peer))
        waiter = await blocked(
            db, link.pid, "INSERT INTO lending.attempts", "$1 = 'ada', $2 = 'k', $3 = 'book'"
        )
        assert not retry.done() and not link.result.done()
        assert "INSERT INTO lending.loans" not in await session_log(waiter)
        assert await state(db) == [[], [], []]
        link.release.set_result(commit)
        expected = "COMMIT" if commit else "ROLLBACK"
        assert await asyncio.wait_for(link.result, 3) == expected
        result = await retry
        await one(db, result)
        retry_log = await session_log(waiter)
        receipt = result.json()
        if commit:
            assert receipt["loan_id"] == original_id
            assert datetime.fromisoformat(receipt["issued_at"]) == original_time
            assert "FROM lending.attempts" in retry_log
            assert "INSERT INTO lending.loans" not in retry_log
        else:
            assert receipt["loan_id"] != original_id
            checks = [
                "FROM lending.permissions",
                "FROM lending.copies",
                "FROM lending.loans",
                "INSERT INTO lending.loans",
            ]
            positions = [retry_log.index(sql) for sql in checks]
            assert positions == sorted(positions)
        print(
            f"first=503 fresh=empty resolution={expected} staged={original_id} retry=201 loan={receipt['loan_id']}"
        )
