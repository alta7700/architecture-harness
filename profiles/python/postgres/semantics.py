"""Interpret a closed subset of the PostgreSQL AST with observed bound values."""

import json
from functools import cache
from pathlib import Path

from reconcile import require
from trial import command


@cache
def parse(sql):
    ((stmt,),) = json.loads(
        command("node", Path(__file__).with_name("parse.mjs"), stdin=json.dumps([sql]))
    )
    return stmt


def column(expr):
    (field,) = expr["ColumnRef"]["fields"]
    return field["String"]["sval"]


def interpret(event):
    ((kind, body),) = parse(event["sql"]).items()
    args = event["args"]
    used = set()

    def value(node):
        if "ParamRef" in node:
            index = node["ParamRef"]["number"]
            require(1 <= index <= len(args), "unknown bind")
            used.add(index)
            return args[index - 1]
        return node["A_Const"]["sval"]["sval"]

    def mapping(pairs):
        result = {}
        for k, v in pairs:
            require(k not in result, "duplicate field")
            result[k] = v
        return result

    def conditions(node):
        if "BoolExpr" in node:
            expr = node["BoolExpr"]
            require(expr["boolop"] == "AND_EXPR", "scope not conjunctive")
            for arg in expr["args"]:
                yield from conditions(arg)
        elif "NullTest" in node:
            expr = node["NullTest"]
            require(expr["nulltesttype"] == "IS_NULL", "wrong null test")
            yield column(expr["arg"]), None
        else:
            expr = node["A_Expr"]
            require(
                expr["kind"] == "AEXPR_OP"
                and expr["name"] == [{"String": {"sval": "="}}],
                "scope not equality",
            )
            yield column(expr["lexpr"]), value(expr["rexpr"])

    reads = set()
    writes = {}
    scope = {}
    conflict = set()
    locked = False
    if kind == "SelectStmt":
        (source,) = body["fromClause"]
        relation = source["RangeVar"]
        reads = set(
            mapping((column(t["ResTarget"]["val"]), True) for t in body["targetList"])
        )
        if "lockingClause" in body:
            (lock,) = body["lockingClause"]
            require(
                lock["LockingClause"]
                == {"strength": "LCS_FORUPDATE", "waitPolicy": "LockWaitBlock"},
                "wrong lock",
            )
            locked = True
        require(
            body["op"] == "SETOP_NONE"
            and not set(body).difference(
                {
                    "targetList",
                    "fromClause",
                    "whereClause",
                    "lockingClause",
                    "limitOption",
                    "op",
                }
            ),
            "unsupported read",
        )
    else:
        relation = body["relation"]
        if kind == "InsertStmt":
            (row,) = body["selectStmt"]["SelectStmt"]["valuesLists"]
            writes = mapping(
                (c["ResTarget"]["name"], value(v))
                for c, v in zip(body["cols"], row["List"]["items"], strict=True)
            )
            if "onConflictClause" in body:
                clause = body["onConflictClause"]
                require(
                    clause["action"] == "ONCONFLICT_NOTHING"
                    and set(clause["infer"]) - {"location"} == {"indexElems"},
                    "wrong conflict",
                )
                conflict = set(
                    mapping(
                        (e["IndexElem"]["name"], True)
                        for e in clause["infer"]["indexElems"]
                    )
                )
        else:
            require(
                kind == "UpdateStmt"
                and set(body) == {"relation", "targetList", "whereClause"},
                "unsupported update",
            )
            writes = mapping(
                (c["ResTarget"]["name"], value(c["ResTarget"]["val"]))
                for c in body["targetList"]
            )
    if kind != "InsertStmt":
        scope = mapping(conditions(body["whereClause"]))
    require(
        len(used) == len(args) and relation["schemaname"] == "lending",
        "ambiguous scope",
    )
    return dict(
        table=relation["relname"],
        reads=reads,
        where=scope,
        writes=writes,
        lock=locked,
        conflict=conflict,
    )
