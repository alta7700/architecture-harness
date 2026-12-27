"""Mutate copies only. Keep independent log times intact in every value shift."""

from datetime import UTC, datetime, timedelta

from reconcile import parameters, require
from semantics import interpret


def witnesses(commands, trial):
    raw = commands["raw"][trial]
    links = [l for l in commands["links"] if l["trial"] == trial]
    (call,) = [c for c in raw["calls"] if c["mode"] == trial.removeprefix("return-")]
    (close,) = [
        l for l in links if l["action"] == "close" and l["process"] == call["process"]
    ]
    (read,) = [
        l for l in links if l["action"] == "current" and l["pid"] == close["pid"]
    ]
    rows = {r["line_num"]: r for r in raw["server"] if r["pid"] == close["pid"]}
    return (
        call["trace"]["events"][close["dispatch"]],
        rows[read["line"] + 1],
        rows[close["line"]],
    )


def mutate(commands, case):
    trial = "return-loan" if case == "rollback" else "return-ack"
    event, lower, upper = witnesses(commands, trial)
    if case == "missing":
        del lower["timestamp"]
        return
    if case == "inverted":
        upper["timestamp"] = "1970-01-01 00:00:00.000 UTC"
        return
    if case == "other session":
        lower["session_id"] = "different"
        return
    if case == "combined":
        del witnesses(commands, "return-loan")[2]["timestamp"]
    original = interpret(event)["writes"]["returned_at"]
    (index,) = [i for i, value in enumerate(event["args"]) if value == original]

    def stamp(row):
        return datetime.strptime(row["timestamp"], "%Y-%m-%d %H:%M:%S.%f UTC").replace(
            tzinfo=UTC
        )

    replacement = {
        "before": stamp(lower) - timedelta(microseconds=1),
        "after": stamp(upper) + timedelta(milliseconds=1),
        "first": stamp(lower),
        "last": stamp(upper) + timedelta(microseconds=999),
    }.get(case, datetime(2099, 1, 1, tzinfo=UTC)).isoformat()
    require(upper["detail"] == parameters(event["args"]), "unmatched clock control")
    if case == "before":
        (loan,) = commands["raw"][trial]["issued"]["rows"]["loans"]
        require(
            datetime.fromisoformat(replacement)
            > datetime.fromisoformat(loan["issued_at"]),
            "control must be after issuance",
        )
    event["args"][index] = replacement
    upper["detail"] = parameters(event["args"])
    if case != "rollback":
        for step in ("initial", "after"):
            (loan,) = commands["raw"][trial][step]["rows"]["loans"]
            require(
                datetime.fromisoformat(loan["returned_at"])
                == datetime.fromisoformat(original),
                "unmatched witness",
            )
            loan["returned_at"] = replacement
