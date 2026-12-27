"""Resolve parsed alternatives using the migrated database, including unexecuted DML."""

import ast
import json
import os
from pathlib import Path

import asyncpg
from reconcile import require
from schema import TABLES, bind, catalog, identity
from source import extract
from trial import command

OWNERS = {
    **{"lending." + name: "lending" for name in TABLES},
    "catalog.titles": "catalog",
}
WRITES = {"UpdateStmt": "UPDATE", "DeleteStmt": "DELETE", "InsertStmt": "INSERT"}
EVENTS = {"INSERT": 4, "DELETE": 8, "UPDATE": 16}


def visit(node):
    if isinstance(node, dict):
        yield from node.items()
        for value in node.values():
            yield from visit(value)
    elif isinstance(node, list):
        for value in node:
            yield from visit(value)


async def resolve(c, link, trees, schema, result):
    loc = f"{link['operation']} {link['actor']} {link['site']['path']}:{link['site']['line']}"
    if link.get("files"):
        loc += " via " + ",".join(link["files"])

    def gap(message):
        result["gaps"].append(loc + " " + message)

    effects = link["effects"] = []
    if len(trees) != 1:
        gap("unsupported statement count or grammar")
    for tree in trees:
        nodes = list(visit(tree))
        ctes = {
            body["ctename"]: body["location"]
            for tag, body in nodes
            if tag == "CommonTableExpr"
        }
        if sum(k == "withClause" for k, v in nodes) > 1 or any(
            k == "recursive" and v for k, v in nodes
        ):
            gap("nested or recursive CTE")
        for tag, body in nodes:
            if (
                tag[0].isupper()
                and tag.endswith("Stmt")
                and tag not in (*WRITES, "SelectStmt")
            ):
                gap("unsupported " + tag)
            if tag == "FuncCall" and not (
                body.get("agg_star")
                and [f.get("String", {}).get("sval") for f in body["funcname"]]
                == ["pg_catalog", "count"]
            ):
                gap("function edge " + str(body["funcname"]))
            if tag in ("intoClause", "tableFunc", "RangeFunction"):
                gap("unsupported " + tag)
            if tag not in (*WRITES, "RangeVar"):
                continue
            rel = body if tag == "RangeVar" else body["relation"]
            name = rel["relname"]
            namespace = rel.get("schemaname")
            if (
                tag == "RangeVar"
                and not namespace
                and name in ctes
                and rel["location"] > ctes[name]
            ):
                # References in the outer SELECT consume the RETURNING projection.
                if any(
                    k == "RangeVar" and v is rel
                    for k, v in visit(
                        next(
                            b
                            for t, b in nodes
                            if t == "CommonTableExpr" and b["ctename"] == name
                        )["ctequery"]
                    )
                ):
                    gap("ambiguous same-name relation inside CTE")
                else:
                    continue
            if "catalogname" in rel:
                gap("cross-database target")
                continue
            names = [namespace, name] if namespace else [name]
            quoted = ".".join('"' + n.replace('"', '""') + '"' for n in names)
            obj = await c.fetchrow(
                """SELECT n.nspname||'.'||r.relname AS target,r.oid,r.relkind::text AS kind,r.relhassubclass,r.relhasrules,r.relrowsecurity
                FROM pg_class r JOIN pg_namespace n ON n.oid=r.relnamespace WHERE r.oid=to_regclass($1)""",
                quoted,
            )
            if not obj:
                gap("unresolved relation " + quoted)
                continue
            target = obj["target"]
            owner = OWNERS.get(target)
            if not owner:
                gap("unknown owner " + target)
            if obj["kind"] != "r" or any(
                obj[k] for k in ("relhassubclass", "relhasrules", "relrowsecurity")
            ):
                gap("opaque relation " + target)
            actions = [WRITES.get(tag, "READ")]
            conflict = body.get("onConflictClause", {}).get("action")
            if conflict == "ONCONFLICT_UPDATE":
                actions.append("UPDATE")
            for action in actions:
                locks = (
                    [v["strength"] for k, v in nodes if k == "LockingClause"]
                    if action == "READ"
                    else []
                )
                effects.append(
                    {
                        "target": target,
                        "oid": obj["oid"],
                        "owner": owner,
                        "action": action,
                        "lock": locks,
                        "offset": rel["location"],
                    }
                )
                if action == "READ":
                    continue
                if owner and link["actor"] and owner != link["actor"]:
                    result["violations"].append(
                        loc + " foreign " + action + " " + target
                    )
                for trigger in schema["triggers"] or []:
                    if trigger["rel"] == target and trigger["events"] & EVENTS[action]:
                        gap(f"{target} -> trigger {trigger['name']}")
                for con in schema["constraints"]:
                    if (
                        action in ("UPDATE", "DELETE")
                        and con["parent"] == target
                        and con["upd" if action == "UPDATE" else "del"]
                        in ("c", "n", "d")
                    ):
                        gap(f"{target} -> cascade {con['rel']} via {con['name']}")
    if len(trees) == 1:
        try:
            stmt = await c.prepare(link["sql"])
            link["columns"] = [[a.name, a.type.name] for a in stmt.get_attributes()]
            link["parameters"] = [t.name for t in stmt.get_parameters()]
            if len(link["parameters"]) != len(link["args"]):
                gap("parameter count")
        except asyncpg.PostgresError as err:
            gap("prepare " + str(err))


def shape(node):
    if isinstance(node, dict):
        return {k: shape(v) for k, v in node.items() if k != "location"}
    if isinstance(node, list):
        return [shape(v) for v in node]
    return node


def reference():
    source = ast.parse(Path(__file__).with_name("reference.txt").read_text())
    return [
        (fn.name, ast.literal_eval(call.args[0]))
        for fn in ast.walk(source)
        if isinstance(fn, ast.AsyncFunctionDef)
        and fn.name in ("claim", "previous", "protect")
        for call in ast.walk(fn)
        if isinstance(call, ast.Call) and ast.unparse(call.func).startswith("self.sql.")
    ]


async def inspect(db, plan, migrations):
    fresh = migrations["raw"]["fresh"]
    bind(fresh["database"], identity(db))
    schema = catalog(db)
    bind(fresh["catalog"], schema)
    db.query(
        """
REVOKE TEMP ON DATABASE library_test FROM PUBLIC;
GRANT USAGE ON SCHEMA lending TO borrower,witness;
GRANT SELECT ON ALL TABLES IN SCHEMA lending TO borrower,witness;
GRANT UPDATE,INSERT ON ALL TABLES IN SCHEMA lending TO borrower;
"""
        + (
            "GRANT USAGE ON SCHEMA catalog TO borrower; GRANT SELECT ON ALL TABLES IN SCHEMA catalog TO borrower;"
            if plan["scope"] in ("transition", "service")
            else ""
        )
    )
    result = extract(plan)
    if plan["scope"] == "service":
        db.query("REVOKE SELECT, UPDATE ON lending.outbox FROM borrower")
    c = await asyncpg.connect(db.url("borrower"))
    try:
        role = dict(
            await c.fetchrow(
                "SELECT current_user AS role,current_schemas(true) AS path,current_database() AS db,pg_backend_pid() AS pid"
            )
        )
        require(
            role["role"] == "borrower"
            and role["path"] == ["pg_catalog", "lending", "public"]
            and role["db"] == db.name,
            "effective session",
        )
        result.update(
            role=role, schema=migrations["schema"], database=fresh["database"]
        )
        if plan["scope"] == "service":
            result["outboxPrivileges"] = dict(
                await c.fetchrow(
                    """SELECT
                    has_table_privilege('lending.outbox','SELECT') AS can_read,
                    has_table_privilege('lending.outbox','INSERT') AS can_insert,
                    has_table_privilege('lending.outbox','UPDATE') AS can_update,
                    has_table_privilege('witness','lending.outbox','SELECT') AS witness_read"""
                )
            )
            require(
                result["outboxPrivileges"]
                == {
                    "can_read": False,
                    "can_insert": True,
                    "can_update": False,
                    "witness_read": True,
                },
                "outbox role separation",
            )
        links = result["links"]
        protected = reference()
        parsed = json.loads(
            command(
                os.environ["NODE_BINARY"],
                Path(__file__).with_name("parse.mjs"),
                stdin=json.dumps([l["sql"] for l in links] + [q for _, q in protected]),
            )
        )
        approved = [
            (name, shape(trees))
            for (name, _), trees in zip(protected, parsed[len(links) :], strict=True)
        ]
        for link, trees in zip(links, parsed[: len(links)], strict=True):
            method = link["site"]["function"].split(".")[-1]
            link["referencePredicate"] = (method, shape(trees)) in approved
            await resolve(c, link, trees, schema, result)
            if plan["scope"] == "service":
                intent = next(
                    (
                        x
                        for x in plan["authority"]["inputs"].values()
                        if x["operation"] == link["operation"]
                    ),
                    None,
                )
                for effect in link["effects"]:
                    if (
                        not intent
                        or effect["action"]
                        not in intent["access"].get(effect["target"], [])
                        or link["actor"] != effect["owner"]
                        or (intent["operation"].startswith("GET ") and effect["lock"])
                    ):
                        result["violations"].append(
                            f"unpermitted access {link['operation']} {link['actor']} {effect['action']} {effect['target']}"
                        )
        return result
    finally:
        await c.close()
