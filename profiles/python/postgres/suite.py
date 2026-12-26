"""Only the runner chooses the required trials, independent of application behavior."""

from copy import deepcopy

from reconcile import require
from scenarios import BASIC, basic, capture
from verify import judge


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
    if plan["probe"] == "single":
        trials = {"single": basic}
    raw = {}
    for name, action in trials.items():
        raw[name] = await capture(db, checks["migrations"], name, action)
    result = verdict(plan, checks, trials, raw)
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
    return result
