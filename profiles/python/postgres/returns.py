"""Independent return observations in the same protected cluster as issuance."""

import asyncio
import json
from datetime import datetime, timedelta
from pathlib import Path

from semantics import interpret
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

    def expect(
        action,
        table,
        result,
        *,
        where=None,
        writes=None,
        lock=False,
        conflict=None,
        reads=None,
    ):
        actual = interpret(tx[action])
        expected = dict(
            table=table,
            reads=set(reads or ()),
            where=where or {},
            writes=writes or {},
            lock=lock,
            conflict=set(conflict or ()),
        )
        require(
            actual == expected and tx[action]["result"] == result,
            "return scope, binds or result: " + action,
        )

    identity = dict(reader=reader, operation="return", request_key=key)
    protected = dict(reader=reader, loan_id=number, copy_id=copy, issued_at=stamp)
    facts = dict(copy_id=copy, issued_at=stamp)
    expect(
        "claim",
        "attempts",
        "INSERT 0 0" if replay else "INSERT 0 1",
        writes=dict(identity, copy_id=""),
        conflict=identity,
    )
    if replay:
        prior = dict(identity, loan_id=1, copy_id=copy)
        expect("previous", "attempts", prior, where=identity, reads=prior, lock=True)
        require((number == 1) == (code == 200), "conflict precedence")
    if "lookup" in actions:
        expect(
            "lookup",
            "loans",
            None if code == 404 else facts,
            where=dict(reader=reader, loan_id=number),
            reads=facts,
        )
    if "current" in actions:
        row = dict(receipt, returned_at=closed[1] if closed else None)
        expect(
            "copy",
            "copies",
            dict(copy_id=copy),
            where=dict(copy_id=copy),
            reads=["copy_id"],
            lock=True,
        )
        expect("current", "loans", row, where=protected, reads=row)
        require(
            tx["copy"]["done"] <= tx["current"]["start"], "fresh protected identity"
        )
    if "close" in actions:
        time = interpret(tx["close"])["writes"]["returned_at"]
        bound = datetime.fromisoformat(time)
        prove(
            bound.utcoffset() == timedelta(0)
            and bound >= datetime.fromisoformat(stamp),
            issues,
            "invalid closure time",
        )
        expect(
            "close",
            "loans",
            "UPDATE 1",
            where=dict(protected, returned_at=None),
            writes=dict(returned_at=time),
        )
        if commit:
            closed = (key, time)
    if "complete" in actions:
        expect(
            "complete",
            "attempts",
            "UPDATE 1",
            where=dict(identity, loan_id=None),
            writes=dict(facts, loan_id=number),
        )
    if "event" in actions:
        expect(
            "event",
            "outbox",
            "INSERT 0 1",
            writes=dict(identity, **facts, loan_id=number, kind="LoanReturned"),
        )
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
