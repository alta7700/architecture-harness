"""Bind ordered Dbmate executions to server transactions and the migrated catalog."""

import json
import re
import shutil
from pathlib import Path

from cluster import digest
from reconcile import STATEMENT, Gap, require
from trial import sha

CATALOG = """
SELECT json_build_object(
'columns', (SELECT json_agg(t ORDER BY n,c,num) FROM (
SELECT ns.nspname n,cl.relname c,cl.relkind kind,a.attnum num,a.attname col,
 format_type(a.atttypid,a.atttypmod) typ,a.attnotnull required,a.attidentity identity,
 pg_get_expr(d.adbin,d.adrelid) def
 FROM pg_class cl JOIN pg_namespace ns ON ns.oid=cl.relnamespace JOIN pg_attribute a ON a.attrelid=cl.oid
 LEFT JOIN pg_attrdef d ON (d.adrelid,d.adnum)=(cl.oid,a.attnum)
 WHERE ns.nspname IN ('lending','catalog','public') AND a.attnum>0 AND NOT a.attisdropped) t),
'indexes',(SELECT json_agg(indexdef ORDER BY indexdef) FROM pg_indexes WHERE schemaname IN ('lending','catalog','public')),
'constraints',(SELECT json_agg(t ORDER BY rel,name) FROM (
 SELECT conrelid::regclass::text rel,conname name,pg_get_constraintdef(oid) def,convalidated valid,
 confrelid::regclass::text parent,confupdtype upd,confdeltype del
 FROM pg_constraint WHERE connamespace IN (SELECT oid FROM pg_namespace WHERE nspname IN ('lending','catalog','public'))) t),
'triggers',(SELECT json_agg(t ORDER BY rel,name) FROM (
 SELECT tgrelid::regclass::text rel,tgname name,pg_get_triggerdef(oid) def,tgenabled enabled,tgtype events
 FROM pg_trigger WHERE NOT tgisinternal) t),
'functions',(SELECT json_agg(pg_get_functiondef(oid) ORDER BY oid) FROM pg_proc WHERE pronamespace IN
 (SELECT oid FROM pg_namespace WHERE nspname IN ('lending','catalog','public'))),
'history',(SELECT json_agg(version ORDER BY version) FROM public.schema_migrations));
"""
SEED = """
WITH loan AS (
 INSERT INTO lending.loans(reader,copy_id) VALUES ('ada','book') RETURNING *
), a AS (
 INSERT INTO lending.attempts SELECT reader,'issue','seed',copy_id,loan_id,issued_at FROM loan RETURNING *
)
INSERT INTO lending.outbox SELECT reader,operation,request_key,loan_id,copy_id,issued_at,'LoanIssued' FROM a;
"""
TABLES = ["permissions", "copies", "loans", "attempts", "outbox"]


def catalog(db):
    return json.loads(db.query(CATALOG))


def identity(db):
    return json.loads(
        db.query(
            "SELECT json_build_object('cluster',system_identifier::text,'database',current_database(),'oid',(SELECT oid FROM pg_database WHERE datname=current_database()),'version',current_setting('server_version_num')) FROM pg_control_system();"
        )
    )


def state(db):
    return {
        "catalog": catalog(db),
        "database": identity(db),
        "rows": {
            name: json.loads(
                db.query(
                    f"SELECT coalesce(json_agg(r ORDER BY r::text),'[]') FROM lending.{name} r;"
                )
            )
            for name in TABLES
        },
    }


def order(run, expected, root, failure=False):
    rows = run["server"]
    require(
        rows and (run["status"] != 0) == failure, "Dbmate status or missing execution"
    )
    applying = re.findall("^Applying: (.+)$", run["stdout"], re.MULTILINE)
    require(applying == [Path(e["path"]).name for e in expected], "Dbmate order")
    actions = []
    for i, r in enumerate(rows):
        match = STATEMENT.fullmatch(r["message"])
        if match and (
            match[1].startswith(
                ("-- migrate:up", "insert into public.schema_migrations")
            )
            or match[1] in ("BEGIN READ WRITE", "COMMIT", "ROLLBACK")
        ):
            actions.append((match[1].strip(), r, rows[i + 1]))
    links = []
    width = 3 if failure else 4
    require(
        len(actions) == width * len(expected), "missing or extra migration transactions"
    )
    for n, item in enumerate(expected):
        chunk = actions[n * width : (n + 1) * width]
        start, body, end = chunk[0], chunk[1], chunk[-1]
        data = (root / item["path"]).read_bytes()
        require(
            sha(data) == item["sha256"]
            and body[0] == data.decode().split("-- migrate:down")[0].strip(),
            "migration bytes",
        )
        require(
            start[0] == "BEGIN READ WRITE"
            and all(
                r["session_id"] == start[1]["session_id"]
                and (
                    r["vxid"] == start[1]["vxid"]
                    or (failure and r is end[1] and r["vxid"].endswith("/0"))
                )
                and r["dbname"] == run["database"]["database"]
                and r["user"] == "runner"
                for _, r, _ in chunk
            ),
            "migration session",
        )
        if failure:
            require(
                end[0] == "ROLLBACK"
                and body[2]["error_severity"] == "ERROR"
                and body[2]["txid"] == end[1]["txid"] > 0,
                "unproved failure",
            )
        else:
            require(
                end[0] == "COMMIT"
                and chunk[2][1]["detail"]
                == "Parameters: $1 = '" + item["version"] + "'"
                and end[1]["txid"] == body[2]["txid"] == chunk[2][1]["txid"] > 0,
                "unproved committed version",
            )
        require(
            end[2]["message"].startswith("duration:") and end[2]["vxid"].endswith("/0"),
            "unresolved migration completion",
        )
        links.append(
            dict(
                **item,
                session=start[1]["session_id"],
                line=body[1]["line_num"],
                xid=end[1]["txid"],
                result=end[0],
            )
        )
    return links


def bind(expected, actual):
    require(expected == actual, "database or schema binding")


def migration(db, root, items, failure=False):
    run = db.migrate(root)
    run["database"] = identity(db)
    run["links"] = order(run, items, root, failure)
    run["catalog"] = catalog(db)
    return run


def qualify(db, plan):
    root = Path.cwd()
    manifest = plan["manifest"]
    target = manifest["target"]
    db.create("library_test")
    fresh = migration(db, root, target)
    require(fresh["catalog"]["history"] == [e["version"] for e in target], "journal")
    require(fresh["database"]["version"] == "180003", "server pin")
    raw = {"fresh": fresh}
    seed = (root / "db/seed.sql").read_text()
    db.query(seed)
    before = state(db)
    raw["repeat"] = migration(db, root, [])
    require(state(db) == before, "repeat changed fresh state")
    raw["seed"] = before
    if plan["scope"] == "transition":
        for fail in (False, True):
            db.create("failed" if fail else "upgrade")
            base = db.work / db.name
            (base / "db/migrations").mkdir(parents=True)
            first, second = target
            shutil.copyfile(first["path"], base / first["path"])
            old = migration(db, base, [first])
            db.query(seed + SEED)
            previous = state(db)
            require(
                all(len(previous["rows"][k]) == 1 for k in TABLES[2:]),
                "populated fixture",
            )
            addition = Path(second["path"]).read_bytes()
            if fail:
                addition = addition.replace(
                    b"-- migrate:down", b"SELECT 1/0;\n-- migrate:down"
                )
            (base / second["path"]).write_bytes(addition)
            run = migration(db, base, [dict(second, sha256=sha(addition))], fail)
            after = state(db)
            require(after["rows"] == previous["rows"], "seed preservation")
            require(
                after["catalog"] == (old if fail else fresh)["catalog"],
                "schema or journal mismatch",
            )
            trial = raw[db.name] = {
                "old": old,
                "previous": previous,
                "pending": run,
                "after": after,
            }
            if not fail:
                trial["repeat"] = migration(db, base, [])
                require(state(db) == after, "upgrade repeat")
        db.name = "library_test"
        for label, check in [
            ("sorted only", lambda: order(dict(fresh, server=[]), target, root)),
            (
                "old schema",
                lambda: bind(fresh["catalog"], raw["upgrade"]["old"]["catalog"]),
            ),
        ]:
            try:
                check()
            except Gap as reason:
                raw[label] = {"exit": 2, "gap": str(reason)}
            else:
                raise ValueError("negative control passed: " + label)
    bind(fresh["catalog"], catalog(db))
    bind(fresh["database"], identity(db))
    return {
        "raw": raw,
        "links": fresh["links"],
        "gaps": [],
        "violations": [],
        "schema": digest(fresh["catalog"]),
    }
