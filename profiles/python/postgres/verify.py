"""Reconstruct each command from protected inputs, PostgreSQL and HTTP observations."""

from collections import defaultdict
from datetime import datetime
from pathlib import Path

from closure import check_clock
from returns import RETURNS, OP, check_returns
from inventory import INTENT
from races import RACES, actors, revocation, verify_wait
from reconcile import RESET, START, Gap, parameters, require, session
from recovery import RECOVERY
from scenarios import BASIC, FAULTS, REVOKE, SNAPSHOT
from trial import sha
from wire import request

CONTROL = "SELECT 1 AS escaped"
END = {"COMMIT;", "ROLLBACK;"}
ISSUE = ["claim", "permission", "copy", "active", "loan", "complete", "event"]
REFUSALS = {
    401: "unauthenticated",
    403: "ineligible",
    404: "missing",
    503: "unconfirmed",
}
LOST = ("ack", "late", "abort")


def prove(ok, issues, reason):
    if not ok:
        issues["violations"].append(reason)


def snapshot(raw, groups, seen, db):
    pid = raw["pid"]
    require(
        pid not in seen
        and raw["role"] == "witness"
        and raw["readonly"] == "on"
        and raw["database"] == db["oid"],
        "fresh SELECT-only observer",
    )
    seen.add(pid)
    sql = session(groups[pid], "witness")
    require(
        "\n".join(s for s, *_ in sql) == SNAPSHOT.strip()
        and len(sql) == 3
        and len({r["vxid"] for _, r, _ in sql}) == 1
        and sql[-1][2]["vxid"].endswith("/0"),
        "snapshot transaction",
    )
    return raw["rows"]


def normalized(row):
    return {
        k: datetime.fromisoformat(v).isoformat() if k == "issued_at" else v
        for k, v in row.items()
    }


def check_state(rows, seed, receipt, values, issues, revoked=False):
    permissions = [
        dict(r, eligible=False) if revoked and r["reader"] == "ada" else r
        for r in seed["permissions"]
    ]
    require(set(rows) == set(seed), "partial final snapshot")
    expected = dict(seed, permissions=permissions)
    if receipt:
        attempt = dict(receipt, operation="issue", request_key=values["key"])
        expected.update(
            loans=[dict(receipt, returned_at=None)],
            attempts=[attempt],
            outbox=[dict(attempt, kind="LoanIssued")],
        )
    for table, records in expected.items():
        prove(
            [normalized(r) for r in rows[table]] == records,
            issues,
            "unexpected durable " + table,
        )


def method(link):
    name = link["site"]["function"].split(".")[-1]
    if name == "protect":
        target = link["effects"][0]["target"]
        return {
            "lending.permissions": "permission",
            "lending.copies": "copy",
            "lending.loans": "active",
        }[target]
    return {"issue": "loan", "record_event": "event"}.get(name, name)


def site_for(event, static, plan, operation):
    site = event["site"]
    path = "src/" + site["path"]
    require(
        plan["sources"][path]["sha256"] == sha(Path(path).read_bytes()), "source bytes"
    )
    if event["sql"].startswith("BEGIN") or event["sql"] in END:
        line = Path(path).read_text().splitlines()[site["line"] - 1]
        action = (
            "start" if event["sql"].startswith("BEGIN") else event["sql"][:-1].lower()
        )
        require(
            site["function"] == "transact" and f"transaction.{action}()" in line,
            "unresolved UoW site",
        )
        return action
    candidates = [
        s
        for s in static
        if s["site"]["path"] == path
        and s["site"]["function"] == site["function"]
        and s["site"]["line"] == site["line"]
        and s["sql"] == event["sql"]
        and s["operation"] == operation
        and s["actor"] == "lending"
    ]
    require(len(candidates) == 1, "unattributed or ambiguous SQL source")
    if operation == OP:
        require(
            plan["authority"]["inputs"]["return"]["operation"] == OP,
            "unapproved operation",
        )
        require(len(candidates[0]["effects"]) == 1, "ambiguous return effect")
        effect = candidates[0]["effects"][0]
        return {
            ("lending.loans", "READ"): "current"
            if "returned_at" in dict(candidates[0]["columns"])
            else "lookup",
            ("lending.loans", "UPDATE"): "close",
            ("lending.attempts", "INSERT"): "claim",
            ("lending.attempts", "READ"): "previous",
            ("lending.attempts", "UPDATE"): "complete",
            ("lending.copies", "READ"): "copy",
            ("lending.outbox", "INSERT"): "event",
        }[effect["target"], effect["action"]]
    action = method(candidates[0])
    if action in ("claim", "previous", "permission", "copy", "active"):
        require(
            candidates[0]["referencePredicate"],
            "unresolved protected row predicate " + action,
        )
    return action


def transaction(item, groups, seen, static, plan, issues):
    trace = item["trace"]
    mode = item["mode"]
    task = trace["task"]
    operation = item["http"]["operation"]
    route = operation.replace("{loanId}", str(item["http"]["request"].get("loan", "")))
    require(
        item["process"] == trace["process"]
        and trace["operation"] == route
        and operation in (INTENT["issue"]["operation"], OP),
        "process or operation",
    )
    streams = item["streams"]
    require(streams, "no authenticated session")
    for stream in streams:
        pid = stream["pid"]
        require(pid not in seen, "reused session identity")
        seen.add(pid)
        rows = session(groups[pid], "borrower")
        if stream is streams[0]:
            records = rows
        else:
            prove(not rows, issues, "unapproved second connection")
            require(not rows and mode in LOST, "unattributed secondary session")
    events = trace["events"]
    require(
        len(records) == len(events) and len(streams) <= 2,
        "server/driver dispatch count",
    )
    if not events:
        require(not records and not trace["phase"], "unexpected unauthenticated work")
        return {}
    stream = streams[0]
    pid = stream["pid"]
    require(
        trace["idle"] == trace["size"] == (0 if mode in LOST else 1),
        "connection cleanup",
    )
    phases = {label: stamp for label, stamp, _ in trace["phase"]}
    require(
        all(t == task for _, _, t in trace["phase"])
        and phases["acquire"] < phases["work"] < phases["settled"] < phases["released"],
        "callback lifetime",
    )
    ends = [r for s, r, _ in records if s in END]
    require(len(ends) == 1 and ends[0]["txid"] > 0, "unresolved transaction end")
    end = ends[0]
    xid = end["txid"]
    if mode not in FAULTS or mode == "policy":
        require(
            phases["settled"] <= phases["policy"] < phases["released"],
            "missing policy boundary",
        )
    tags = stream["tags"]
    result = {
        "pid": pid,
        "xid": xid,
        "session": end["session_id"],
        "actions": [],
        "released": stream.get("released"),
        "end": end["message"].split()[-1].rstrip(";"),
    }
    assigned = False
    for i, ((sql, r, done), event) in enumerate(zip(records, events, strict=True)):
        require(
            event["seq"] == i
            and event["pid"] == pid
            and event["sql"]
            == ("COMMIT;" if sql == "ROLLBACK;" and mode == "abort" else sql)
            and r.get("detail") == parameters(event["args"]),
            "dispatch, SQL or binds",
        )
        if sql == RESET:
            require(
                (
                    i == len(events) - 1
                    or i == len(events) - 2
                    and events[-1]["sql"] == CONTROL
                )
                and r["txid"] == 0
                and event["result"] == "RESET"
                and event["site"] is None,
                "pool reset",
            )
            continue
        if sql == CONTROL:
            action = "retained"
            prove(False, issues, "escaped statement during " + event["stage"])
            require(event["stage"] in ("policy", "released"), "escape timing")
        else:
            action = site_for(event, static, plan, operation)
        require(event["task"] == task, "task attribution")
        if action in (
            "permission",
            "copy",
            "active",
            "previous",
            "loan",
            "retained",
            "lookup",
            "current",
        ):
            require(event["method"] == "fetchrow", "row driver method")
        else:
            require(event["method"] == "execute", "command driver method")
        if action != "retained" or event["stage"] != "released":
            require(
                r["vxid"] == end["vxid"]
                and not r["vxid"].endswith("/0")
                and r["txid"] == (xid if assigned else 0),
                "transaction continuity",
            )
            if sql in END:
                require(
                    done["txid"] == 0
                    and done["vxid"].endswith("/0")
                    and sql[:-1] in tags,
                    "completion proof",
                )
            else:
                require(
                    done["vxid"] == r["vxid"] and done["txid"] in (0, xid),
                    "transaction split",
                )
                require(not assigned or done["txid"] == xid, "lost XID")
                assigned = done["txid"] == xid
        else:
            require(
                r["vxid"] != end["vxid"]
                and done["vxid"] == r["vxid"]
                and done["txid"] == 0
                and event["result"] == {"escaped": 1}
                and records[i - 1][0] == RESET,
                "outside UoW",
            )
        issues["links"].append(
            {
                "operation": operation,
                "actor": "lending",
                "request": item["http"]["request"],
                "process": item["process"],
                "session": end["session_id"],
                "pid": pid,
                "xid": xid if r["vxid"] == end["vxid"] else r["txid"],
                "vxid": r["vxid"],
                "line": r["line_num"],
                "task": task,
                "site": event["site"]
                if action != "retained"
                else {"path": "service.py", "function": "challenge"},
                "dispatch": i,
                "action": action,
            }
        )
        if action == "retained":
            continue
        if action == "start":
            prove(sql == START, issues, "changed isolation " + sql)
        elif sql in END:
            require(stream["confirmed"] > event["start"], "wire completion")
            if event["sql"] == "COMMIT;":
                prove(
                    event["stage"] == "policy"
                    and stream["requested"] > phases.get("policy", float("inf")),
                    issues,
                    "early commit",
                )
            if item["http"]["status"] in (200, 201):
                require(
                    stream["confirmed"]
                    <= event["done"]
                    < trace["response"]
                    <= item["http"]["received"],
                    "unconfirmed success",
                )
            if mode in LOST:
                require(
                    stream["dropped"] and "error" in event and "done" not in event,
                    "lost acknowledgement",
                )
            else:
                require(
                    stream["confirmed"] <= event["done"] < item["http"]["received"]
                    and event["result"] == sql[:-1],
                    "reply before completion",
                )
        else:
            require(
                event["stage"] == "work"
                and phases["work"]
                <= event["start"]
                <= event["done"]
                <= phases["settled"],
                "callback scope",
            )
            if operation == OP and action == "close":
                check_clock(groups[pid], records, i, result, event, issues)
            result["actions"].append(action)
            result[action] = event
    require(
        records[0][0].startswith("BEGIN")
        and (records[-1][0] == RESET or mode in LOST or records[-1][0] == CONTROL),
        "transaction and cleanup",
    )
    for point in (
        ["released"]
        + (["policy"] if "policy" in phases else [])
        + (
            ["completion"]
            if "requested" in stream
            and "policy" in phases
            and stream["requested"] > phases["policy"]
            else []
        )
        + (["sibling"] if mode == "cancel" else [])
    ):
        prove(
            trace["expiry"][point] == "outside transaction scope",
            issues,
            "scope open at " + point,
        )
    return result


def outcome(item, tx, values, status, issues, receipt=None, replay=False, active=False):
    http = item["http"]
    require(http["request"] == values, "substituted HTTP request")
    prove(
        http["status"] == status
        and http["client"] == (None if item["mode"] == "http" else status),
        issues,
        f"expected HTTP {status}",
    )
    if status in REFUSALS or status == 409:
        detail = REFUSALS.get(status, "key_conflict" if replay else "unavailable")
        prove(http["body"] == {"detail": detail}, issues, "refusal or leaked receipt")
    if status == 401:
        prove(not tx, issues, "unauthenticated database work")
        return None
    mode = item["mode"]
    reader, key, copy = values["reader"], values["key"], values["copy"]
    expected = (
        ["claim", "previous"]
        if replay
        else ISSUE[:4]
        if status in (403, 404, 409)
        else ISSUE
    )
    if mode in FAULTS:
        require(
            item["trace"]["injected"] == mode
            and item["trace"]["exception"]
            == ("CancelledError" if mode == "cancel" else "Injected"),
            "fault injection",
        )
        expected = ISSUE[
            : 1
            if mode == "cancel"
            else len(ISSUE)
            if mode == "policy"
            else ISSUE.index(mode) + 1
        ]
    require(tx["actions"] == expected, "missing or displaced command actions")
    prove(
        tx["end"]
        == ("COMMIT" if status in (201, 503) and mode != "abort" else "ROLLBACK"),
        issues,
        "wrong transaction outcome",
    )
    claim = tx["claim"]
    require(
        claim["args"] == [reader, key, copy]
        and claim["result"] == ("INSERT 0 0" if replay else "INSERT 0 1"),
        "attempt identity or claim",
    )
    if replay:
        prev = tx["previous"]
        require(
            prev["args"] == [reader, key] and "FOR UPDATE" in prev["sql"],
            "attempt lock",
        )
        prove(
            prev["result"] == dict(receipt, operation="issue", request_key=key),
            issues,
            "substituted prior attempt",
        )
    if "permission" in expected:
        for action, bind, lock in [
            ("permission", reader, "FOR SHARE"),
            ("copy", copy, "FOR UPDATE"),
            ("active", copy, "returned_at IS NULL"),
        ]:
            op = tx[action]
            require(
                op["args"] == [bind] and lock in op["sql"], "prerequisite " + action
            )
        require(
            tx["permission"]["result"] == {"eligible": status != 403}
            and tx["copy"]["result"] == (None if status == 404 else {"copy_id": copy})
            and tx["active"]["result"]
            == ({"loan_id": receipt["loan_id"]} if active else None),
            "protected results",
        )
    if "loan" in expected:
        loan = tx["loan"]
        receipt = loan["result"]
        require(
            loan["args"] == [reader, copy]
            and receipt["reader"] == reader
            and receipt["copy_id"] == copy,
            "receipt actor",
        )
        loan_id, stamp = receipt["loan_id"], receipt["issued_at"]
        for action, args, result in [
            ("complete", [reader, key, loan_id, stamp], "UPDATE 1"),
            ("event", [reader, key, loan_id, copy, stamp], "INSERT 0 1"),
        ]:
            if action in expected:
                require(
                    tx[action]["args"] == args and tx[action]["result"] == result,
                    "effect association",
                )
    if status == 201:
        prove(
            isinstance(http["body"], dict) and normalized(http["body"]) == receipt,
            issues,
            "substituted receipt",
        )
    return receipt


def verify(raw, plan, checks, issues):
    fresh = checks["migrations"]["raw"]["fresh"]
    seed = checks["migrations"]["raw"]["seed"]["rows"]
    require(
        raw["database"] == fresh["database"]
        and raw["schema"]
        == checks["effects"]["schema"]
        == checks["migrations"]["schema"],
        "stale database or schema",
    )
    groups = defaultdict(list)
    for r in raw["server"]:
        groups[r["pid"]].append(r)
    seen = set()
    require(
        snapshot(raw["before"], groups, seen, raw["database"]) == seed,
        "unexpected initial rows",
    )
    rows = snapshot(raw["after"], groups, seen, raw["database"])
    require(
        raw["server"][0]["pid"] == raw["before"]["pid"]
        and raw["server"][-1]["pid"] == raw["after"]["pid"],
        "observer order",
    )
    calls = raw["calls"]
    transactions = [
        transaction(item, groups, seen, checks["effects"]["links"], plan, issues)
        for item in calls
    ]
    xids = sorted({r["txid"] for r in raw["server"] if r["txid"]})
    lower, upper = [int(raw[k]["snapshot"].split(":")[0]) for k in ("before", "after")]
    require(
        xids == list(range(lower, upper))
        and raw["before"]["snapshot"] == f"{lower}:{lower}:"
        and raw["after"]["snapshot"] == f"{upper}:{upper}:",
        "unresolved XID interval",
    )
    receipt = None
    name = raw["name"]
    if name in RETURNS:
        check_returns(raw, groups, seen, transactions, rows, seed, issues)
        require(set(groups) == seen, "unaccounted session")
        return
    if name in RECOVERY:
        recovery(raw, groups, seen, transactions, rows, seed, issues)
        require(set(groups) == seen, "unaccounted session")
        return
    if name in RACES:
        kind, first = RACES[name]
        require(
            snapshot(raw["pending"], groups, seen, raw["database"]) == seed,
            "business effect during wait",
        )
        if kind == "permission":
            update = revocation(raw, groups, seen)
            issue = transactions[0]
            require(len(calls) == 1, "permission participants")
            if first:
                verify_wait(
                    raw, groups, seen, update, issue, issue["permission"], "permission"
                )
            else:
                verify_wait(
                    raw,
                    groups,
                    seen,
                    issue,
                    update,
                    {"sql": REVOKE, "args": ["ada"]},
                    "permission",
                )
            receipt = outcome(calls[0], issue, request(), 403 if first else 201, issues)
            check_state(rows, seed, receipt, request(), issues, True)
        else:
            require(
                len(calls) == 2
                and calls[first]["mode"] == "hold"
                and calls[1 - first]["mode"] == "normal",
                "acquisition order",
            )
            winner, other = transactions[first], transactions[1 - first]
            identity = actors(kind)
            duplicate = kind == "key"
            action = "claim" if duplicate else "copy"
            verify_wait(raw, groups, seen, winner, other, other[action], kind)
            require(
                winner[action]["args"] == other[action]["args"],
                "different protected row",
            )
            receipt = outcome(calls[first], winner, identity[first], 201, issues)
            outcome(
                calls[1 - first],
                other,
                identity[1 - first],
                201 if duplicate else 409,
                issues,
                receipt,
                duplicate,
                not duplicate,
            )
            check_state(rows, seed, receipt, identity[first], issues)
        require(set(groups) == seen, "unaccounted session")
        return
    for item, tx, step, (values, status) in zip(
        calls, transactions, raw["steps"], BASIC[name], strict=True
    ):
        observed = snapshot(step, groups, seen, raw["database"])
        require(
            item["mode"] == (name if name in FAULTS else "normal"),
            "missing required injection",
        )
        lower += bool(tx)
        require(step["snapshot"] == f"{lower}:{lower}:", "stale step snapshot")
        replay = bool(receipt and values["reader"] == "ada")
        result = outcome(
            item,
            tx,
            values,
            status,
            issues,
            receipt,
            replay,
            status == 409 and not replay,
        )
        if status == 201:
            receipt = result
        check_state(observed, seed, receipt, {"key": "k"}, issues)
    check_state(rows, seed, receipt, {"key": "k"}, issues)
    require(set(groups) == seen, "unaccounted session")


def judge(raw, plan, checks):
    issues = {"links": [], "gaps": [], "violations": []}
    # A dropped hook must not erase proof of an extra SQL-producing backend.
    sessions = {
        r.get("pid")
        for r in raw.get("server", [])
        if r.get("user") == "borrower"
        and r.get("message", "").startswith(("statement:", "execute "))
    }
    if len(sessions) > len(raw.get("calls", [])):
        issues["violations"].append("extra SQL-producing session")
    try:
        verify(raw, plan, checks, issues)
    except (Gap, KeyError, ValueError, IndexError, TypeError, AttributeError) as err:
        issues["gaps"].append(str(err))
    issues["exit"] = 2 if issues["gaps"] else 1 if issues["violations"] else 0
    return issues


def recovery(raw, groups, seen, transactions, rows, seed, issues):
    name = raw["name"]
    calls = raw["calls"]
    first, retry = calls[:2]
    original, second = transactions[:2]
    require(
        first["mode"] == name
        and retry["mode"] == "normal"
        and first["process"] != retry["process"]
        and original["pid"] != second["pid"],
        "distinct attempts",
    )
    http = first["http"]
    stream = first["streams"][0]
    require(
        stream["requested"]
        < http["received"]
        < raw["initial"]["observed"]
        < second["claim"]["start"],
        "first response or retry sequence",
    )
    lost_http = name == "http"
    prove((http["delivered"] == 0) == lost_http, issues, "wrong transport outcome")
    receipt = outcome(first, original, request(), 201 if lost_http else 503, issues)
    initial = snapshot(raw["initial"], groups, seen, raw["database"])
    pending = name in ("late", "abort")
    if pending:
        require(
            len(calls) == 2
            and raw["initial"]["snapshot"] == f"{original['xid']}:{original['xid']}:"
            and initial
            == snapshot(raw["pending"], groups, seen, raw["database"])
            == seed,
            "invisible pending attempt",
        )
        verify_wait(raw, groups, seen, original, second, second["claim"], "key")
        require(
            second["claim"]["start"]
            < raw["wait"]["observed"]
            < stream["released"]
            < second["claim"]["done"]
            and stream["released"] < stream["confirmed"],
            "unserialized retry",
        )
        require(original["claim"]["args"] == second["claim"]["args"], "wrong retry key")
    else:
        require(
            len(calls) == 3 and stream["confirmed"] < http["received"],
            "completion before loss",
        )
        check_state(initial, seed, receipt, request(), issues)
        revocation(raw, groups, seen)
        restarted = snapshot(raw["restart"], groups, seen, raw["database"])
        check_state(restarted, seed, receipt, request(), issues, True)
        require(
            raw["initial"]["observed"]
            < raw["revocation"]
            < raw["restart"]["observed"]
            < second["claim"]["start"],
            "eligibility change",
        )
        outcome(
            calls[2], transactions[2], request(copy="other"), 409, issues, receipt, True
        )
    final = outcome(retry, second, request(), 201, issues, receipt, name != "abort")
    if name == "abort":
        prove(final["loan_id"] != receipt["loan_id"], issues, "aborted loan reused")
    else:
        prove(final == receipt, issues, "wrong original receipt")
    check_state(rows, seed, final, request(), issues, not pending)
