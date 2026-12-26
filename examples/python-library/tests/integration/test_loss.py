import asyncio

import asyncpg
import pytest

from .support import issue, one, service, state
from .wire import CommitLink, drop_http


@pytest.mark.parametrize("fault", ["database", "http"])
async def test_committed_loss(db: asyncpg.Connection, fault: str) -> None:
    if fault == "database":
        link = CommitLink()
        async with link.listen() as dsn, service(dsn) as api:
            response = await issue(api)
            assert await asyncio.wait_for(link.result, 3) == "COMMIT"
            assert response.status_code == 503 and response.json() == {"detail": "unconfirmed"}
    else:
        async with service() as api:
            lost = await drop_http(api)
            await one(db, lost)
    committed = await state(db)
    assert [len(rows) for rows in committed] == [1, 1, 1]
    await db.execute("UPDATE lending.permissions SET eligible=false WHERE reader='ada'")
    async with service() as restarted:
        replay = await issue(restarted)
        await one(db, replay)
        if fault == "http":
            assert replay.content == lost.content
        changed = await issue(restarted, copy="absent")
        assert changed.status_code == 409 and changed.json() == {"detail": "key_conflict"}
        foreign = await issue(restarted, "b", spoof="ada")
        assert foreign.status_code == 409 and foreign.json() == {"detail": "unavailable"}
        assert (await issue(restarted, key="fresh")).status_code == 403
        assert await state(db) == committed
