"""Bound a native client's closure bind by independent PostgreSQL wall-clock records."""

import re
from datetime import UTC, datetime, timedelta

from reconcile import Gap, require
from semantics import interpret

RESOLUTION = timedelta(milliseconds=1)


def server_time(row):
    text = row["timestamp"]
    require(
        re.fullmatch(
            r"[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3} UTC", text
        ),
        "unrecognized PostgreSQL log resolution or zone",
    )
    return datetime.strptime(text, "%Y-%m-%d %H:%M:%S.%f UTC").replace(tzinfo=UTC)


def check_clock(rows, records, index, tx, event, issues):
    # transaction() has already matched the three dispatches, their binds and
    # transaction identities. Use only this backend's own ordered log for time.
    try:
        require(
            tx["actions"][-2:] == ["copy", "current"],
            "missing protected read before close",
        )
        lock = records[index - 2][1]
        _, read, finished = records[index - 1]
        _, update, done = records[index]
        require(
            lock["line_num"]
            < read["line_num"]
            < finished["line_num"]
            < update["line_num"]
            < done["line_num"],
            "unresolved statement order",
        )
        window = rows[lock["line_num"] - 1 : done["line_num"]]
        require(
            all(
                r["pid"] == tx["pid"]
                and r["session_id"] == tx["session"]
                and r["txid"] == tx["xid"]
                and r["vxid"] == update["vxid"]
                for r in window
            ),
            "different backend or transaction",
        )
        times = [server_time(r) for r in window]
        require(times == sorted(times), "unordered server times")
        # JSON log instants are truncated to milliseconds. Even two identical
        # log stamps admit every microsecond within that single millisecond.
        lower = server_time(finished)
        limit = server_time(update) + RESOLUTION
        bound = datetime.fromisoformat(interpret(event)["writes"]["returned_at"])
        if bound.utcoffset() != timedelta(0) or not lower <= bound < limit:
            issues["violations"].append(
                "closure time outside protected server interval"
            )
    except (Gap, KeyError, IndexError, TypeError, ValueError, OverflowError) as error:
        # Keep reconciling independent effects even if time cannot be established.
        issues["gaps"].append("incomplete closure clock: " + str(error))
