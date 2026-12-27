"""Disposable adverse catalogs. Keep this separate from the actual probe schema."""

import asyncio
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "python/worker")]
import asyncpg
from cluster import cluster
from effects import resolve
from schema import catalog
from trial import command


async def controls(db):
    db.create("edges")
    db.query("""
CREATE SCHEMA lending;
CREATE SCHEMA catalog;
CREATE TABLE public.schema_migrations(version text);
CREATE TABLE lending.copies(copy_id text PRIMARY KEY);
CREATE TABLE catalog.titles(copy_id text REFERENCES lending.copies ON DELETE CASCADE PRIMARY KEY,title text);
CREATE FUNCTION lending.side_effect() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO catalog.titles VALUES (NEW.copy_id,'sample');
 RETURN NEW;
END $$;
CREATE TRIGGER indirect AFTER INSERT ON lending.copies FOR EACH ROW EXECUTE FUNCTION lending.side_effect();
CREATE FUNCTION lending.change() RETURNS void LANGUAGE SQL AS $$ DELETE FROM catalog.titles $$;
GRANT USAGE ON SCHEMA lending,catalog TO borrower;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA lending,catalog TO borrower;
""")
    schema = catalog(db)
    inputs = {
        "trigger": "INSERT INTO lending.copies VALUES ('a')",
        "cascade": "DELETE FROM lending.copies",
        "function": "SELECT lending.change()",
        "unknown owner": "DELETE FROM public.schema_migrations",
        "mixed": "WITH x AS (DELETE FROM catalog.titles) DELETE FROM lending.copies",
    }
    c = await asyncpg.connect(db.url("borrower"))
    try:
        parsed = json.loads(
            command(
                os.environ["NODE_BINARY"],
                HERE / "parse.mjs",
                stdin=json.dumps(list(inputs.values())),
            )
        )
        for (name, sql), trees in zip(inputs.items(), parsed, strict=True):
            result = {"gaps": [], "violations": []}
            link = {
                "actor": "lending",
                "operation": "synthetic",
                "site": {"path": "fixture", "line": 1},
                "sql": sql,
                "args": [],
            }
            await resolve(c, link, trees, schema, result)
            assert any(
                (name if name != "mixed" else "cascade") in g for g in result["gaps"]
            ), result
            assert bool(result["violations"]) == (name == "mixed")
            print(name, 2, result)
        upsert = "INSERT INTO lending.copies VALUES ('a') ON CONFLICT(copy_id) DO UPDATE SET copy_id=excluded.copy_id RETURNING OLD.copy_id, NEW.copy_id"
        assert tuple(await c.fetchrow(upsert)) == (None, "a")
        assert tuple(await c.fetchrow(upsert)) == ("a", "a")
        assert await c.fetchval("SELECT title FROM catalog.titles") == "sample"
        assert (
            await c.execute(
                "WITH x AS (DELETE FROM lending.copies RETURNING *) SELECT * FROM x"
            )
            == "SELECT 1"
        )
        assert not await c.fetchval("SELECT count(*) FROM catalog.titles")
        print("direct, trigger, upsert insert and update, CTE and cascade observed")
    finally:
        await c.close()


with cluster() as db:
    asyncio.run(controls(db))
