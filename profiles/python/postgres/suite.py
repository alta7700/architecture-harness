"""Only the runner chooses the required trials, independent of application behavior."""

import subprocess
from copy import deepcopy

import asyncpg
from races import RACES, race
from reconcile import Gap, require
from recovery import RECOVERY, recover
from scenarios import BASIC, basic, capture
from verify import judge
from returns import RETURNS, execute


def verdict(plan, checks, required, raw):
    result = {"raw": raw, "links": [], "gaps": [], "violations": []}
    for name in required:
        if name not in raw or raw[name].get("name") != name:
            result["gaps"].append("missing trial " + name)
            continue
        checked = judge(raw[name], plan, checks)
        for key in ("violations", "gaps"):
            result[key].extend(name + ": " + message for message in checked[key])
        result["links"].extend(dict(link, trial=name) for link in checked["links"])
    result["exit"] = 2 if result["gaps"] else 1 if result["violations"] else 0
    return result


async def suite(db, plan, checks):
    trials = dict.fromkeys(BASIC, basic)
    trials.update(dict.fromkeys(RACES, race))
    trials.update(dict.fromkeys(RECOVERY, recover))
    if plan["authority"].get("transition"):
        trials.update(dict.fromkeys(RETURNS, execute))
    if plan["probe"] == "single":
        trials = {"single": basic}
    raw = {}
    for name, action in trials.items():
        try:
            raw[name] = await capture(db, checks["migrations"], name, action)
        except (
            Gap,
            TimeoutError,
            ValueError,
            OSError,
            EOFError,
            subprocess.SubprocessError,
            asyncpg.PostgresError,
        ) as err:
            # Do not continue on an uncertain cluster. Keep completed trials and
            # independently established ownership findings in the same report.
            result = verdict(plan, checks, trials, raw)
            result["gaps"].append(f"{name}: capture failed ({type(err).__name__})")
            return result
    result = verdict(plan, checks, trials, raw)
    result["diagnostics"] = {
        name: {
            "wait": trial.get("wait"),
            "requests": [
                {
                    "operation": item["http"]["operation"],
                    "statements": sum(
                        e["stage"] == "work" for e in item["trace"]["events"]
                    ),
                    "transactions": sum(
                        e["sql"].startswith("BEGIN") for e in item["trace"]["events"]
                    ),
                    "externalInside": int("external" in item),
                }
                for item in trial["calls"]
            ],
        }
        for name, trial in raw.items()
    }
    controls = result["controls"] = {}
    if not result["exit"]:
        for label, edit in [
            ("missing server", lambda t: t["server"].pop(2)),
            ("missing task", lambda t: t["calls"][0]["trace"]["events"][2].pop("task")),
            ("old schema", lambda t: t.update(schema="previous")),
            ("no final rows", lambda t: t.pop("after")),
        ]:
            altered = deepcopy(raw["single"])
            edit(altered)
            checked = judge(altered, plan, checks)
            require(checked["exit"] == 2, label + " accepted")
            controls[label] = checked["gaps"]
        if "copy-0" in raw:
            missing = verdict(
                plan, checks, trials, {k: v for k, v in raw.items() if k != "key-1"}
            )
            require(missing["exit"] == 2, "missing order accepted")
            controls["missing order"] = missing["gaps"]
            for label, edit, exit_code in [
                ("sequential", lambda t: t.pop("wait"), 2),
                ("unrelated", lambda t: t["wait"].update(target="0"), 2),
                (
                    "duplicate winners",
                    lambda t: t["calls"][1]["http"].update(status=201, client=201),
                    1,
                ),
            ]:
                altered = deepcopy(raw["copy-0"])
                edit(altered)
                checked = judge(altered, plan, checks)
                require(checked["exit"] == exit_code, label + " accepted")
                controls[label] = checked["gaps"] + checked["violations"]
        if "late" in raw:
            for trial, label, edit, code in [
                (
                    "late",
                    "empty read implies rollback",
                    lambda t: t["calls"][0]["http"].update(
                        body={"detail": "rolled back"}
                    ),
                    1,
                ),
                (
                    "abort",
                    "stranded key",
                    lambda t: t["calls"][1]["http"].update(
                        status=409, client=409, body={"detail": "key_conflict"}
                    ),
                    1,
                ),
                (
                    "ack",
                    "duplicate effect",
                    lambda t: t["after"]["rows"]["outbox"].append(
                        t["after"]["rows"]["outbox"][0]
                    ),
                    1,
                ),
                (
                    "http",
                    "invented status",
                    lambda t: t["calls"][0]["http"].update(client=201),
                    1,
                ),
                (
                    "ack",
                    "substituted receipt",
                    lambda t: t["calls"][1]["http"]["body"].update(loan_id=99),
                    1,
                ),
                (
                    "abort",
                    "unresolved completion",
                    lambda t: t["calls"][0]["streams"][0].pop("confirmed"),
                    2,
                ),
                (
                    "late",
                    "unattributed retry",
                    lambda t: t["calls"][1]["trace"]["events"][1].pop("site"),
                    2,
                ),
                ("late", "missing final state", lambda t: t["after"].pop("rows"), 2),
                ("abort", "no retry contention", lambda t: t.pop("wait"), 2),
            ]:
                altered = deepcopy(raw[trial])
                edit(altered)
                checked = judge(altered, plan, checks)
                require(checked["exit"] == code, label + " accepted")
                controls[label] = checked["gaps"] + checked["violations"]
    return result
