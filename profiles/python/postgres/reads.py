"""Protected read examples. Never derive expected rows from the candidate response."""

from collections import defaultdict
from datetime import datetime

from inventory import INTENT
from reconcile import RESET, Gap, parameters, require, session
from scenarios import observe
from verify import prove, snapshot
from wire import call, request

LIST = INTENT["list"]["operation"]
PAGE = [
    ["loan_id", "int8"],
    ["reader", "text"],
    ["copy_id", "text"],
    ["issued_at", "timestamptz"],
    ["returned_at", "timestamptz"],
]
COLUMNS = {
    "page": (["text", "int8", "int8"], PAGE),
    "total": (["text"], [["count", "int8"]]),
    "labels": (["text[]"], [["copy_id", "text"], ["title", "text"]]),
}
BEGIN = "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;"
STAMP = "2028-02-29T00:00:00.000001+00:00"
PRIOR = "2028-02-28T23:59:59.999999+00:00"


def seed(db, actors):
    # Deterministic inputs include a missing label and equal-typed, distinct identifiers.
    db.query(
        "TRUNCATE catalog.titles, lending.loans,lending.attempts,lending.outbox,lending.copies RESTART IDENTITY;"
    )
    for i, actor in enumerate(actors, 1):
        db.query(f"""
INSERT INTO lending.copies VALUES ('id{i}');
INSERT INTO lending.loans(reader,copy_id,issued_at) VALUES ('{actor}','id{i}','{PRIOR}');
INSERT INTO lending.attempts VALUES ('{actor}','issue','k{i}','id{i}',{i},'{PRIOR}');
INSERT INTO lending.outbox VALUES ('{actor}','issue','k{i}',{i},'id{i}','{PRIOR}','LoanIssued');
INSERT INTO catalog.titles SELECT 'id{i}', 'label{i}' WHERE {i}<>2;
""")


def expected(rows, reader, offset, limit):
    active = sorted(
        (
            r
            for r in rows["loans"]
            if r["reader"] == reader and r["returned_at"] is None
        ),
        key=lambda r: r["loan_id"],
    )
    return [
        dict(r, title="label" + str(r["loan_id"]) if r["loan_id"] != 2 else None)
        for r in active[offset : offset + limit]
    ], len(active)


def projection(body, items, count, result):
    prove(
        type(body.get("total")) is int and body["total"] == count,
        result,
        "count isolation",
    )
    actual = body.get("items")
    if not isinstance(actual, list) or len(actual) != len(items):
        prove(False, result, "page cardinality")
        return
    for row, wanted in zip(actual, items, strict=True):
        try:
            issued = datetime.fromisoformat(row["issued_at"]).isoformat()
            prove(
                type(row["loan_id"]) is int and dict(row, issued_at=issued) == wanted,
                result,
                "decoded page mapping",
            )
        except (ValueError, KeyError, TypeError):
            prove(False, result, "invalid timestamp or row")


def verify(name, raw, case, checks, result):
    reader, offset, limit = case
    groups = defaultdict(list)
    for row in raw["server"]:
        groups[row["pid"]].append(row)
    seen = set()
    before, after = (
        snapshot(raw[k], groups, seen, checks["effects"]["database"])
        for k in ("before", "after")
    )
    prove(before == after, result, "read changed durable rows")
    item = raw["call"]
    http, trace = item["http"], item["trace"]
    require(
        http["operation"] == trace["operation"] == LIST
        and item["process"] == trace["process"]
        and http["request"] == values(*case),
        "read actor, operation or process",
    )
    require(len(item["streams"]) == 1, "unexpected pool sessions")
    stream = item["streams"][0]
    pid = stream["pid"]
    require(pid not in seen and set(groups) == seen | {pid}, "unexpected read session")
    records = session(groups[pid], "borrower")
    events = trace["events"]
    require(len(records) == len(events), "unattributed read SQL")
    if not reader:
        prove(
            http["status"] == http["client"] == 401
            and http["body"] == {"detail": "unauthenticated"}
            and not events,
            result,
            "unauthenticated disclosure",
        )
        return
    prove(http["status"] == http["client"] == 200, result, "list status")
    items, count = expected(before, reader, offset, limit)
    projection(http["body"], items, count, result)
    require(
        trace["activity"] == [r["returned_at"] is None for r in before["loans"]],
        "domain predicate",
    )
    actions = []
    labels = []
    for i, ((sql, row, done), ev) in enumerate(zip(records, events, strict=True)):
        require(
            ev["pid"] == pid
            and ev["seq"] == i
            and sql == ev["sql"]
            and ev["done"] < trace["response"] < http["received"],
            "read attribution",
        )
        args = ev["args"]
        if args and isinstance(args[0], list):
            args = ["{" + ",".join(args[0]) + "}"]
        require(row.get("detail") == parameters(args), "read parameters")
        if sql == RESET:
            require(ev["result"] == "RESET" and ev["site"] is None, "reset")
            continue
        require(ev["task"] == trace["task"], "unresolved read task")
        if sql in (BEGIN, "COMMIT;"):
            require(row["vxid"] == records[0][1]["vxid"], "different read transaction")
            actions.append(sql)
            continue
        site = ev["site"]
        matching = [
            l
            for l in checks["effects"]["links"]
            if l["operation"] == LIST
            and l["sql"] == sql
            and l["site"]["path"] == "src/" + site["path"]
            and l["site"]["line"] == site["line"]
            and l["site"]["function"] == site["function"]
        ]
        require(len(matching) == 1, "ambiguous read site")
        link = matching[0]
        action = (
            "labels"
            if link["actor"] == "catalog"
            else "total"
            if ev["method"] == "fetchval"
            else "page"
        )
        actions.append(action)
        prove(
            (link["parameters"], link["columns"]) == COLUMNS[action],
            result,
            "prepared " + action,
        )
        if action == "labels":
            require(
                ev["start"] > stream["confirmed"]
                and row["vxid"] != records[0][1]["vxid"]
                and records[i - 1][0] == records[i + 1][0] == RESET
                and records[i - 1][2]["vxid"].endswith("/0")
                and row["vxid"] != records[i + 1][1]["vxid"],
                "Catalog inside snapshot",
            )
            labels.extend(ev["args"][0])
            prove(
                all(r["title"] == "label" + r["copy_id"][2:] for r in ev["result"]),
                result,
                "Catalog mapping",
            )
        else:
            require(
                row["vxid"] == done["vxid"] == records[0][1]["vxid"], "snapshot split"
            )
            prove(
                args == ([reader] if action == "total" else [reader, limit, offset]),
                result,
                "page binds",
            )
            wanted = (
                count
                if action == "total"
                else [{k: v for k, v in r.items() if k != "title"} for r in items]
            )
            prove(ev["result"] == wanted, result, "decoded " + action)
        result["links"].append(
            {
                "operation": LIST,
                "trial": name,
                "actor": link["actor"],
                "site": site,
                "session": row["session_id"],
                "line": row["line_num"],
                "pid": pid,
                "task": ev["task"],
                "vxid": row["vxid"],
                "action": action,
            }
        )
    require(
        actions[:4] == [BEGIN, "page", "total", "COMMIT;"]
        and all(a == "labels" for a in actions[4:]),
        "read order or isolation",
    )
    prove(labels == [r["copy_id"] for r in items], result, "label request")
    if len(actions) > 5:
        prove(False, result, "per-row Catalog lookup")
    external = item.get("external")
    require(bool(external) == (name == "responder"), "missing or unexpected responder")
    if external:
        require(
            external["pid"] == pid
            and external["task"] == trace["task"]
            and events[2]["done"] < external["observed"] < stream["requested"]
            and trace["reply"] == "unavailable",
            "external call outside transaction",
        )
    result["diagnostics"][name] = {
        "externalInside": int(bool(external)),
        "operation": LIST,
        "statements": len(actions) - 2,
        "transactions": 1,
        "lookups": len(actions) - 4,
    }


def values(reader, offset, limit):
    return dict(
        request(reader),
        operation=LIST,
        query=f"?offset={offset}&limit={limit}&reader=cy",
    )


async def reads(db, checks):
    result = {"links": [], "raw": {}, "gaps": [], "violations": [], "diagnostics": {}}
    actors = ["ada", "ben"] * 5 + ["ben", "ben"]
    cases = {"one": ("ada", 0, 20), "twenty": ("ada", 0, 20), "anonymous": ("", 0, 3)}
    cases["responder"] = ("ada", 0, 3)
    cases.update(
        {
            f"{reader}-{offset}": (reader, offset, 3)
            for reader in ("ada", "ben")
            for offset in (0, 3, 6, 9)
        }
    )
    cases["closed"] = ("ada", 0, 3)
    for name, case in cases.items():
        if name in ("one", "twenty", "anonymous"):
            seed(
                db,
                actors
                if name == "anonymous"
                else ["ada"] * (1 if name == "one" else 20),
            )
        if name == "closed":
            db.query(f"UPDATE lending.loans SET returned_at='{STAMP}' WHERE loan_id=1;")
        offset = db.log.stat().st_size
        before = observe(db)
        item = await call(
            db,
            values(*case),
            mode="responder" if name == "responder" else "normal",
            activity=[r["returned_at"] for r in before["rows"]["loans"]],
        )
        after = observe(db)
        raw = result["raw"][name] = {
            "before": before,
            "call": item,
            "after": after,
            "server": db.records(offset, after["pid"]),
        }
        try:
            verify(name, raw, case, checks, result)
        except (Gap, KeyError, TypeError, IndexError, AttributeError, ValueError) as e:
            result["gaps"].append(name + ": " + str(e))
    return result
