"""Reconcile the closed first-loan trial. Never infer a missing client site from SQL."""

import ast
import itertools
import re
import tempfile
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from trial import REPO, REQUESTS, SNAPSHOT, source

RESET = "SELECT pg_advisory_unlock_all();\nCLOSE ALL;\nUNLISTEN *;\nRESET ALL;"
START = "BEGIN ISOLATION LEVEL READ COMMITTED;"
END = "ROLLBACK;"
STATEMENT = re.compile(r"(?:statement|execute [^:]+): (.*)", re.DOTALL)


class Gap(Exception):
    pass


def require(ok, message):
    if not ok:
        raise Gap(message)


def parameters(args):
    def value(arg):
        if isinstance(arg, str) and "T" in arg:
            stamp = datetime.fromisoformat(arg)
            return stamp.strftime("%Y-%m-%d %H:%M:%S.%f").rstrip("0").rstrip(".") + "+00"
        return str(arg)

    return (
        "Parameters: " + ", ".join(f"${i} = '{value(arg)}'" for i, arg in enumerate(args, 1))
        if args
        else None
    )


def sites(project, raw):
    # This traversal is specific to the straight-line fault path of the pinned tree.
    with tempfile.TemporaryDirectory() as work:
        root = Path(work) / "src"
        require(source(project, root, raw["variant"]) == raw["sources"], "source digest")
        tree = ast.parse((root / REPO).read_text())
        result = []
        for fn in ast.walk(tree):
            if not isinstance(fn, ast.AsyncFunctionDef) or fn.name not in (
                "claim",
                "protect",
                "issue",
                "complete",
                "record_event",
            ):
                continue
            for call in sorted(ast.walk(fn), key=lambda n: getattr(n, "lineno", 0)):
                if (
                    isinstance(call, ast.Call)
                    and isinstance(call.func, ast.Attribute)
                    and call.func.attr in ("row", "execute", "fetch")
                ):
                    result.append(
                        (
                            ast.literal_eval(call.args[0]),
                            {
                                "path": REPO,
                                "line": call.lineno,
                                "function": "Repository." + fn.name,
                            },
                        )
                    )
        shared = "library/shared/postgres.py"
        lines = (root / shared).read_text().splitlines()

        def boundary(statement):
            return {"path": shared, "line": lines.index(statement) + 1, "function": "transact"}

        return [
            (START, boundary("        await transaction.start()")),
            *result,
            (END, boundary("            await transaction.rollback()")),
            (RESET, None),
        ]


def session(rows, role):
    first, last = rows[0], rows[-1]
    require(
        first["message"].startswith("connection received:")
        and last["message"].startswith("disconnection:")
        and f" user={role} database=library_test " in last["message"]
        and rows[1]["message"].startswith(
            f'connection authenticated: identity="{role}" method=scram-sha-256 '
        )
        and rows[2]["message"].split()[:4]
        == ["connection", "authorized:", "user=" + role, "database=library_test"],
        "missing session boundary",
    )
    for n, r in enumerate(rows, 1):
        require(
            r["line_num"] == n
            and r["pid"] == first["pid"]
            and r["session_start"] == first["session_start"]
            and r["error_severity"] == "LOG"
            and r.get("user", role) == role
            and (n == 1 or (r["user"] == role and r["dbname"] == "library_test")),
            f"incomplete server stream at line {n}",
        )
    statements = []
    for row, following in itertools.pairwise(rows):
        match = STATEMENT.fullmatch(row["message"])
        if match:
            require(following["message"].startswith("duration:"), "missing execution completion")
            statements.append((match[1], row, following))
        else:
            require(
                row["message"].startswith(("connection ", "duration:")), "unknown server record"
            )
    return statements


def witness(raw, sessions):
    for key in ("before", "after"):
        obs = raw[key]
        require(
            obs["role"] == "witness" and obs["readonly"] == "on" and obs["snapshot"],
            key + " read-only snapshot",
        )
        groups = [rows for rows in sessions.values() if rows[0]["pid"] == obs["pid"]]
        require(len(groups) == 1 and groups[0][-1]["user"] == "witness", key + " observer session")
        records = session(groups[0], "witness")
        sql = [s for s, *_ in records]
        require(
            "\n".join(sql) == SNAPSHOT.strip() and len(records) == 3, key + " observer statements"
        )
        vxid = records[0][1]["vxid"]
        require(
            not vxid.endswith("/0")
            and all(r["vxid"] == vxid and r["txid"] == 0 for _, r, _ in records)
            and records[-1][2]["vxid"].endswith("/0"),
            key + " observer transaction",
        )
        for table in ("copies", "permissions", "loans", "attempts", "outbox"):
            require("FROM lending." + table in sql[1] and table in obs, key + " missing " + table)
    pids = [r["pid"] for r in raw["server"]]
    require(
        raw["before"]["pid"] != raw["after"]["pid"]
        and pids[0] == raw["before"]["pid"]
        and pids[-1] == raw["after"]["pid"],
        "observer reuse or order",
    )
    first, last = raw["before"]["pid"], raw["after"]["pid"]
    require(
        pids
        == [first] * pids.count(first)
        + [pid for pid in pids if pid not in (first, last)]
        + [last] * pids.count(last),
        "observer interleaving",
    )
    # Exclusive fresh cluster, no writers outside the measured invocations.
    # Both snapshots must be quiescent. Every allocated XID must have ended
    # before the final snapshot, including the last direct-connection write.
    xids = sorted({r["txid"] for r in raw["server"] if r["txid"]})
    require(xids and xids[0] > 0 and xids[-1] - xids[0] + 1 == len(xids), "incomplete XID interval")
    for key, boundary in (("before", xids[0]), ("after", xids[-1] + 1)):
        require(raw[key]["snapshot"] == f"{boundary}:{boundary}:", key + " snapshot XID boundary")
    require(
        raw["before"]["permissions"]
        == [{"reader": k, "eligible": k != "cy"} for k in ("ada", "ben", "cy")]
        and raw["before"]["copies"] == [{"copy_id": k} for k in ("book", "other")]
        and all(raw["before"][key] is None for key in ("loans", "attempts", "outbox")),
        "seed",
    )


def executions(rows, events):
    records = session(rows, "borrower")
    require(len(records) == len(events) and events, "unmatched dispatch count")
    pairs, active = [], []
    for (sql, r, done), e in zip(records, events, strict=True):
        line = r["line_num"]
        require(
            sql == e["sql"] and r.get("detail") == parameters(e["args"]),
            f"SQL or parameters line {line}",
        )
        require(r["vxid"] and not r["vxid"].endswith("/0"), f"missing vxid line {line}")
        method = (
            "fetchrow"
            if sql.startswith(("SELECT ", "INSERT INTO lending.loans")) and sql != RESET
            else "execute"
        )
        require(e["method"] == method, f"driver method line {line}")
        if sql == RESET:
            require(not active and e["result"] == "RESET", "unexpected pool reset")
            continue
        if not active:
            require(sql in (START, "BEGIN;") and e["result"] == "BEGIN", "missing begin")
        else:
            require(
                sql not in (START, "BEGIN;") and active[0][1]["vxid"] == r["vxid"],
                "transaction boundary",
            )
        active.append((e, r, done))
        if sql == END:
            xid = r["txid"]
            require(
                xid > 0
                and e["result"] == "ROLLBACK"
                and done["txid"] == 0
                and done["vxid"].endswith("/0"),
                "unconfirmed rollback",
            )
            for index, (event, record, finish) in enumerate(active):
                # The first DML immediately follows BEGIN and assigns the XID.
                require(
                    len(active) >= 3
                    and record["txid"] == (0 if index < 2 else xid)
                    and finish["txid"] == (0 if index == 0 or event["sql"] == END else xid)
                    and (event["sql"] == END or finish["vxid"] == record["vxid"]),
                    "inconsistent transaction",
                )
                pairs.append(
                    {
                        "dispatch": event["seq"],
                        "session": r["session_id"],
                        "pid": r["pid"],
                        "line": record["line_num"],
                        "vxid": r["vxid"],
                        "xid": xid,
                        "rollback": line,
                    }
                )
            active = []
    require(not active, "open transaction")
    return pairs


def check_calls(raw, expected):
    calls, events = raw["client"]["calls"], raw["client"]["events"]
    require(len(calls) == len(REQUESTS) and len({c["task"] for c in calls}) == 2, "call inventory")
    require([e["seq"] for e in events] == list(range(len(events))), "missing or reordered dispatch")
    require(
        [e["call"] for e in events] == [i for i in range(len(calls)) for _ in expected],
        "call order",
    )
    for i, request in enumerate(REQUESTS):
        call = calls[i]
        require(call["request"] == request and call["fault"] == "after-outbox", "attempt or fault")
        group = [e for e in events if e["call"] == i]
        require(
            [(e["sql"], e["site"]) for e in group] == expected, "ambiguous or missing source site"
        )
        require(
            all(type(e["task"]) is int and e["task"] == call["task"] for e in group[:-1]),
            "scoped task",
        )
        reader, key, copy = request["reader"], request["key"], request["copy_id"]
        claim = group[1]
        loan, complete, outbox = group[-5:-2]
        row = loan["result"]
        ref = [row["loan_id"], row["issued_at"]]
        require(
            claim["args"] == [reader, key, copy]
            and claim["result"] == "INSERT 0 1"
            and loan["args"] == [reader, copy]
            and row["reader"] == reader
            and row["copy_id"] == copy
            and complete["args"] == [reader, key, *ref]
            and complete["result"] == "UPDATE 1"
            and outbox["args"] == [reader, key, ref[0], copy, ref[1]]
            and outbox["result"] == "INSERT 0 1",
            "attempt, generated values or staged effects",
        )
        for e in group[2:-5]:
            if e["sql"].startswith("SELECT"):
                require(
                    e["args"] == [reader if "permissions" in e["sql"] else copy], "read parameters"
                )
                if "permissions" in e["sql"]:
                    permissions = {p["reader"]: p["eligible"] for p in raw["before"]["permissions"]}
                    require(
                        e["result"] == {"eligible": True}
                        and e["result"]["eligible"] is permissions[reader],
                        "permission result disagrees with seed",
                    )
                elif "copies" in e["sql"]:
                    require(
                        e["result"] == {"copy_id": copy} and e["result"] in raw["before"]["copies"],
                        "copy result disagrees with seed",
                    )
                else:
                    require(
                        "lending.loans" in e["sql"]
                        and e["result"] is None
                        and raw["before"]["loans"] is None,
                        "active loan result disagrees with seed",
                    )
            elif e["sql"].startswith("UPDATE"):
                require(e["args"] == ["ben"] and e["result"] == "UPDATE 1", "extra effect")
    require(len({e["pid"] for e in events if e["sql"] == START}) == 1, "pool not reused")


def reconcile(project, raw):
    gaps, violations, links = [], [], []

    def check(label, fn):
        try:
            return fn()
        except (Gap, KeyError, IndexError, ValueError, TypeError, AttributeError) as err:
            gaps.append(f"{label}: {err}")

    groups = defaultdict(list)
    for r in raw.get("server", []):
        groups[r["session_id"]].append(r)
    check("observer", lambda: witness(raw, groups))
    for table in ("copies", "permissions", "loans", "attempts", "outbox"):
        if (
            table in raw.get("before", {})
            and table in raw.get("after", {})
            and raw["before"][table] != raw["after"][table]
        ):
            violations.append("durable change: " + table)
    observers = {raw.get(k, {}).get("pid") for k in ("before", "after")}
    app = {
        sid: rows
        for sid, rows in groups.items()
        if not (rows[0]["pid"] in observers and rows[-1].get("user") == "witness")
    }
    # Count server-side sessions even if the driver stream has been lost entirely.
    authorized = [
        sid
        for sid, rows in app.items()
        if any(r["message"].startswith("connection authorized: user=borrower ") for r in rows)
    ]
    if len(authorized) > 1:
        violations.append("multiple application sessions: " + ", ".join(authorized))
    events = raw.get("client", {}).get("events", [])
    if not app or len({rows[0]["pid"] for rows in app.values()}) != len(app):
        gaps.append("missing or ambiguous backend lifetime")
    if {e.get("pid") for e in events} != {rows[0]["pid"] for rows in app.values()}:
        gaps.append("session inventory differs from dispatches")
    pairs = []
    for sid, rows in app.items():
        pid = rows[0]["pid"]
        if sid not in authorized:
            gaps.append("unexpected session " + sid)
        pairs.extend(
            check(
                sid,
                lambda rows=rows, pid=pid: executions(rows, [e for e in events if e["pid"] == pid]),
            )
            or []
        )
    check("Lending.issue", lambda: check_calls(raw, sites(project, raw)))
    if not gaps:
        # The fixture runs calls serially. A session must fall inside the exact
        # invocation, even if a different attempt issues identical SQL and binds.
        timeline = {(r["session_id"], r["line_num"]): i for i, r in enumerate(raw["server"])}
        ordered = sorted(pairs, key=lambda p: timeline[p["session"], p["line"]])
        if [p["dispatch"] for p in ordered] != sorted(p["dispatch"] for p in pairs):
            gaps.append("interleaved session order")
        ends = [p for p in pairs if events[p["dispatch"]]["sql"] == END]
        xids = {r["txid"] for r in raw["server"] if r["txid"]}
        if len(ends) != len(xids) or {p["xid"] for p in ends} != xids:
            gaps.append("missing or duplicate transaction completion")
        primary = [p for p in pairs if events[p["dispatch"]]["sql"] == START]
        if len({p["xid"] for p in primary}) != 2 or len({p["vxid"] for p in primary}) != 2:
            gaps.append("distinct primary transactions")
    if not gaps:
        for pair in pairs:
            event = events[pair["dispatch"]]
            links.append(
                dict(
                    **pair,
                    task=event["task"],
                    site=event["site"],
                    operation="issue",
                    owner="Lending",
                    attempt=REQUESTS[event["call"]],
                )
            )
    return {
        "exit": 2 if gaps else 1 if violations else 0,
        "gaps": gaps,
        "violations": violations,
        "links": links,
    }
