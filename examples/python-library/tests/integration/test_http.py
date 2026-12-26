import asyncpg
import httpx

from .support import issue, one, state


async def test_http(db: asyncpg.Connection, client: httpx.AsyncClient) -> None:
    assert (await client.post("/loans", json={})).status_code == 401
    for actor, copy, code, detail in [
        ("", "book", 401, "unauthenticated"),
        ("unknown", "book", 401, "unauthenticated"),
        ("c", "book", 403, "ineligible"),
        ("c", "absent", 403, "ineligible"),
        ("a", "absent", 404, "missing"),
    ]:
        result = await issue(client, actor, copy=copy, spoof="ada")
        assert result.status_code == code
        assert result.json() == {"detail": detail}
        assert await state(db) == [[], [], []]
    winner = await issue(client, spoof="ben")
    await one(db, winner)
    loser = await issue(client, "b", key="new")
    assert loser.status_code == 409 and loser.json() == {"detail": "unavailable"}
    await one(db, winner)


async def test_refused_key_can_be_reused(db: asyncpg.Connection, client: httpx.AsyncClient) -> None:
    assert (await issue(client, "c")).status_code == 403
    assert await state(db) == [[], [], []]
    await db.execute("UPDATE lending.permissions SET eligible=true WHERE reader='cy'")
    await one(db, await issue(client, "c"), "cy")
