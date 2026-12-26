"""Join literal route declarations with sandboxed FastAPI composition."""

import ast
import json
import os
import sys
from collections import defaultdict
from pathlib import Path

from trial import command

HERE = Path(__file__).resolve().parent
INTENT = json.loads((HERE.parent / "discovery/intent.json").read_text())


def participants(result):
    root = Path.cwd() / "src"
    policy = f"""(version 1)(allow default)(deny network*)(deny file-write*)
(deny process-fork)(deny signal)(deny file-read* (subpath "/Users"))
(allow file-read* (subpath "{HERE.parent}") (subpath "{root}"))"""
    raw = command(
        "sandbox-exec",
        "-p",
        policy,
        sys.executable,
        "-IB",
        HERE.parent / "discovery/server.py",
        "inventory",
        "library",
        env={
            "PATH": os.environ["PATH"],
            "DATABASE_URL": "postgresql://127.0.0.1:1/offline",
        },
        cwd=root,
    )
    routes = result["registrations"] = json.loads(raw)["registrations"]
    operations = defaultdict(set)
    seen = set()
    for route in routes:
        op = route.get("operation")
        if not op or op in seen:
            result["gaps"].append("ambiguous registration")
            continue
        seen.add(op)
        endpoint = route["endpoint"]
        path = Path("src") / endpoint["path"]
        declared = [
            d.func.attr.upper() + " " + d.args[0].value
            for n in ast.walk(ast.parse(path.read_text()))
            if isinstance(n, ast.AsyncFunctionDef)
            and n.name == endpoint["name"].split(".")[-1]
            for d in n.decorator_list
            if d.lineno == endpoint["line"]
            and isinstance(d, ast.Call)
            and isinstance(d.func, ast.Attribute)
            and d.args
            and isinstance(d.args[0], ast.Constant)
            and isinstance(d.args[0].value, str)
        ]
        if declared != [op]:
            result["gaps"].append("unresolved route " + op)
        methods = set()
        for target in route["participants"]:
            src = Path("src") / target["path"]
            if "application" in src.parts:
                for node in ast.walk(ast.parse(src.read_text())):
                    if (
                        isinstance(node, ast.AsyncFunctionDef)
                        and node.lineno == target["line"]
                    ):
                        methods.update(
                            n.func.attr
                            for n in ast.walk(node)
                            if isinstance(n, ast.Call)
                            and isinstance(n.func, ast.Attribute)
                        )
        for target in route["participants"]:
            fn = target["name"]
            if target.get("repository") and fn.split(".")[-1] not in methods:
                continue
            operations[("src/" + target["path"], fn, target["line"])].add(op)
    return operations
