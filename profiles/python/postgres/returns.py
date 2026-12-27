"""Independent return observations in the same protected cluster as issuance."""

import asyncio
import json
from datetime import datetime, timedelta
from pathlib import Path

from races import contention, verify_wait
from reconcile import require
from scenarios import FAULTS, observe
from wire import call, request, service

OP = json.loads(
    (Path(__file__).resolve().parent.parent / "discovery/returns.json").read_text()
)["transition"]["intent"]["return"]["operation"]
WRITES = ["claim", "lookup", "copy", "current", "close", "complete", "event"]
RACES = {f"return-{kind}-{i}": (kind, i) for kind in ("key", "copy") for i in (0, 1)}
MODES = {f"return-{mode}": mode for mode in (*FAULTS, "late", "abort", "ack", "http")}
RETURNS = ["return-basic", "return-other", *RACES, *MODES]


def target(reader="ada", key="k", loan=1):
    return dict(request(reader, key), operation=OP, loan=loan)


def steps(name):
    if name == "return-other":
        return [(target(key="right"), 200)]
    return [
        (target(""), 401),
        (target("ben"), 404),
        (target(loan=7), 404),
        (target(), 200),
        (target(), 200),
        (target(loan=7), 409),
        (target(key="fresh"), 409),
        (target("ben"), 404),
        (target(loan=7, key="fresh"), 404),
    ]


def pair(kind):
    return [target(), target(key="k" if kind == "key" else "right")]


def issuance(name):
    return request(copy="other" if name == "return-other" else "book")


async def execute(db, raw):
    name = raw["name"]
    calls = raw["calls"]
    calls.append(await call(db, issuance(name)))
    raw["issued"] = observe(db)
    if name in RACES:
        kind, first = RACES[name]
        gates = [asyncio.Event(), asyncio.Event()]

        def actor(i):
            return service(
                db, pair(kind)[i], "hold" if i == first else "normal", gates[i]
            )

        async with actor(0) as left, actor(1) as right:
            calls.extend([left[2], right[2]])
            leader = (left, right)[first][0]
            gates[first].set()
            await leader.hold.wait()
            gates[1 - first].set()
            await contention(db, raw)
            require(not left[1].done() and not right[1].done(), "serial returns")
            leader.release.set()
            await asyncio.gather(left[1], right[1])
    elif name in MODES:
        mode = MODES[name]
        if mode in ("late", "abort"):
            async with service(db, target(), mode) as (relay, task, first):
                await relay.hold.wait()
                await task
                raw["initial"] = observe(db)
                async with service(db, target()) as (_, retry, second):
                    await contention(db, raw)
                    require(not retry.done(), "return retry failed to wait")
                    relay.release.set()
                    await retry
                    calls.extend([first, second])
        else:
            calls.append(await call(db, target(), mode))
            raw["initial"] = observe(db)
            calls.append(await call(db, target()))
    else:
        for values, _ in steps(name):
            calls.append(await call(db, values))
            raw.setdefault("steps", []).append(observe(db))


def returned(item, tx, values, code, receipt, issues, closed=None, mode="normal"):
    from verify import prove

    http = item["http"]
    require(
        http["request"] == values and http["operation"] == OP and item["mode"] == mode,
        "wrong return input",
    )
    prove(
        http["status"] == code and http["client"] == (None if mode == "http" else code),
        issues,
        "return status",
    )
    key, reader, number = values["key"], values["reader"], values["loan"]
    copy, stamp = receipt["copy_id"], receipt["issued_at"]
    replay = bool(closed and key == closed[0] and reader == "ada")
    if code == 200:
        prove(
            http["body"]
            == dict(
                operation="return", reader="ada", loan_id=str(number), copy_id=copy
            ),
            issues,
            "wrong return receipt",
        )
    elif code != 500:
        detail = {
            401: "unauthenticated",
            404: "missing",
            409: "key_conflict" if replay else "already_returned",
            503: "unconfirmed",
        }
        prove(http["body"] == {"detail": detail[code]}, issues, "leak or wrong refusal")
    if code == 401:
        require(not tx, "anonymous transaction")
        return closed
    actions = (
        ["claim", "previous"]
        if replay
        else WRITES[:2]
        if code == 404
        else WRITES[:4]
        if code == 409
        else WRITES
    )
    if mode in FAULTS:
        require(
            item["trace"]["injected"] == mode
            and item["trace"]["exception"]
            == ("CancelledError" if mode == "cancel" else "Injected"),
            "missing injection",
        )
        actions = WRITES[
            : WRITES.index(
                {"loan": "close", "policy": "event", "cancel": "claim"}.get(mode, mode)
            )
            + 1
        ]
    require(tx["actions"] == actions, "unexpected return access")
    commit = code in (200, 503) and mode != "abort"
    prove(
        tx["end"] == ("COMMIT" if commit else "ROLLBACK"), issues, "return completion"
    )

    def expect(action, args, result):
        op = tx[action]
        require(
            op["args"] == args and op["result"] == result,
            "return binds or result: " + action,
        )
        return " ".join(op["sql"].split())

    claim = expect("claim", [reader, key], "INSERT 0 0" if replay else "INSERT 0 1")
    require(
        "ON CONFLICT (reader, operation, request_key) DO NOTHING" in claim
        and "'return', $2, ''" in claim,
        "claim scope",
    )
    if replay:
        previous = expect(
            "previous",
            [reader, key],
            dict(
                reader=reader,
                operation="return",
                request_key=key,
                loan_id=1,
                copy_id=copy,
            ),
        )
        require(
            "reader=$1 AND operation='return' AND request_key=$2 FOR UPDATE"
            in previous,
            "recovery scope",
        )
        require((number == 1) == (code == 200), "conflict precedence")
    if "lookup" in actions:
        lookup = expect(
            "lookup",
            [reader, number],
            None if code == 404 else dict(copy_id=copy, issued_at=stamp),
        )
        require("reader=$1 AND loan_id=$2" in lookup, "borrower scope")
    if "current" in actions:
        lock = expect("copy", [copy], dict(copy_id=copy))
        current = expect(
            "current",
            [reader, number, copy, stamp],
            dict(receipt, returned_at=closed[1] if closed else None),
        )
        require(
            "copy_id=$1 FOR UPDATE" in lock
            and "reader=$1 AND loan_id=$2 AND copy_id=$3 AND issued_at=$4" in current
            and tx["copy"]["done"] <= tx["current"]["start"],
            "fresh protected identity",
        )
    if "close" in actions:
        time = tx["close"]["args"][-1]
        require(
            datetime.fromisoformat(time).utcoffset() == timedelta(0)
            and datetime.fromisoformat(time) >= datetime.fromisoformat(stamp),
            "invalid closure time",
        )
        sql = expect("close", [number, reader, copy, stamp, time], "UPDATE 1")
        require(
            "SET returned_at=$5 WHERE loan_id=$1 AND reader=$2 AND copy_id=$3 AND issued_at=$4 AND returned_at IS NULL"
            in sql,
            "closure scope",
        )
        if commit:
            closed = (key, time)
    if "complete" in actions:
        sql = expect("complete", [reader, key, copy, number, stamp], "UPDATE 1")
        require(
            "reader=$1 AND operation='return' AND request_key=$2 AND loan_id IS NULL"
            in sql,
            "completion scope",
        )
    if "event" in actions:
        sql = expect("event", [reader, key, number, copy, stamp], "INSERT 0 1")
        require("'LoanReturned'" in sql and "'return'" in sql, "event scope")
    return closed


def check_returns(raw, groups, seen, txs, rows, seed, issues):
    from verify import outcome, normalized, prove, snapshot, check_state

    name = raw["name"]
    initial, *calls = raw["calls"]
    issued, *txs = txs
    receipt = outcome(initial, issued, issuance(name), 201, issues)
    require(
        receipt["loan_id"] == 1 and initial["mode"] == "normal", "wrong initial loan"
    )

    def observe_step(step):
        return snapshot(step, groups, seen, raw["database"])

    before = observe_step(raw["issued"])
    check_state(before, seed, receipt, issuance(name), issues)

    def state(observed, closed):
        expected = before
        if closed:
            key, stamp = closed
            ref = dict(receipt, request_key=key, operation="return")
            expected = dict(
                before,
                loans=[dict(receipt, returned_at=stamp)],
                attempts=[*before["attempts"], ref],
                outbox=[*before["outbox"], dict(ref, kind="LoanReturned")],
            )

        def canonical(table):
            result = []
            for row in table:
                row = normalized(row)
                if row.get("returned_at"):
                    row["returned_at"] = datetime.fromisoformat(
                        row["returned_at"]
                    ).isoformat()
                result.append(json.dumps(row, sort_keys=True))
            return sorted(result)

        require(set(observed) == set(expected), "partial snapshot")
        for k, v in expected.items():
            prove(canonical(observed[k]) == canonical(v), issues, "return state " + k)

    require(
        all(c["http"]["received"] > raw["issued"]["observed"] for c in calls),
        "missing issuance boundary",
    )

    def wait(first, kind):
        holder, waiter = txs[first], txs[1 - first]
        action = "claim" if kind == "key" else "copy"
        stmt = waiter[action]
        require(holder[action]["args"] == stmt["args"], "different protected resource")
        verify_wait(raw, groups, seen, holder, waiter, stmt, kind)
        require(
            stmt["start"] < raw["wait"]["observed"] < holder["released"] < stmt["done"],
            "waiting statement interval",
        )
        state(observe_step(raw["pending"]), None)

    closed = None
    if name in RACES:
        kind, first = RACES[name]
        require(len(txs) == 2, "return race participants")
        wait(first, kind)
        for i in [first, 1 - first]:
            closed = returned(
                calls[i],
                txs[i],
                pair(kind)[i],
                200 if first == i or kind == "key" else 409,
                receipt,
                issues,
                closed,
                "hold" if first == i else "normal",
            )
    elif name in MODES:
        mode = MODES[name]
        a, b = calls
        x, y = txs
        require(
            a["process"] != b["process"]
            and a["http"]["received"]
            < raw["initial"]["observed"]
            < y["claim"]["start"],
            "wrong restart order",
        )
        code = 500 if mode in FAULTS else 200 if mode == "http" else 503
        closed = returned(a, x, target(), code, receipt, issues, mode=mode)
        pending = mode in ("late", "abort")
        if pending:
            wait(0, "key")
        if mode not in FAULTS:
            stream = a["streams"][0]
            require(
                stream["requested"] < a["http"]["received"]
                and (stream["confirmed"] < a["http"]["received"]) != pending
                and (a["http"]["delivered"] == 0) == (mode == "http"),
                "wrong loss interval",
            )
        state(observe_step(raw["initial"]), None if pending else closed)
        closed = returned(b, y, target(), 200, receipt, issues, closed)
    else:
        xid = issued["xid"] + 1
        for item, tx, (values, status), step in zip(
            calls, txs, steps(name), raw["steps"], strict=True
        ):
            closed = returned(item, tx, values, status, receipt, issues, closed)
            xid += bool(tx)
            require(
                step["snapshot"] == f"{xid}:{xid}:"
                and step["observed"] > item["http"]["received"],
                "stale step snapshot",
            )
            state(observe_step(step), closed)
    require(closed, "missing closure")
    state(rows, closed)
