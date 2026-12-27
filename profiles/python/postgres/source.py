"""Enumerate supported SQL expressions without importing the candidate."""

import ast
import itertools
import re
import subprocess
from collections import defaultdict
from pathlib import Path

from bindings import FILE, PATH, Bindings
from inventory import participants
from trial import sha

SINKS = {
    "row",
    "execute",
    "fetch",
    "fetchrow",
    "fetchval",
    "prepare",
    "executemany",
    "fetchmany",
    "cursor",
    "copy_records_to_table",
    "copy_to_table",
}

ROOT = Path("src/library/modules")


class Templates:
    def __init__(self, path, plan, issues, bindings):
        self.path = path
        self.sources = plan["sources"]
        self.issues = issues
        self.reads = bindings.reads

    def expand(self, node, seen=()):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            return [(node.value, ())]
        if isinstance(node, ast.Name):
            values = self.reads[node]
            if (
                not values
                or None in values
                or node in seen
                or PATH in values
                or FILE in values
            ):
                self.issues["gaps"].append(
                    f"{self.path}:{node.lineno} mutated or shadowed SQL name {node.id}"
                )
            if node in seen:
                return []
            definitions = sorted(
                (v for v in values if isinstance(v, ast.expr)),
                key=lambda v: (v.lineno, v.col_offset),
            )
            return [item for v in definitions for item in self.expand(v, (*seen, node))]
        if isinstance(node, ast.IfExp):
            return self.expand(node.body, seen) + self.expand(node.orelse, seen)
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
            parts = [node.left, node.right]
        elif isinstance(node, ast.JoinedStr):
            parts = node.values
        else:
            expr = ast.unparse(node)
            match = re.fullmatch(
                r"Path\(__file__\)\.with_name\('(\w+\.sql)'\)\.read_text\((?:encoding='utf-8')?\)",
                expr,
            )
            if match and all(
                self.reads[ref] == {PATH if ref.id == "Path" else FILE}
                for ref in ast.walk(node)
                if isinstance(ref, ast.Name)
            ):
                file = self.path.with_name(match[1])
                if (
                    file.is_file()
                    and not file.is_symlink()
                    and str(file) in self.sources
                    and sha(file.read_bytes()) == self.sources[str(file)]["sha256"]
                ):
                    return [(file.read_text(), (str(file),))]
            if (
                isinstance(node, ast.FormattedValue)
                and not node.format_spec
                and node.conversion == -1
            ):
                if (
                    isinstance(node.value, ast.IfExp)
                    or isinstance(node.value, ast.Name)
                    and any(isinstance(v, ast.expr) for v in self.reads[node.value])
                ):
                    return self.expand(node.value, seen)
                return [("\x00", ())]
            if (
                isinstance(node, ast.Attribute)
                and isinstance(node.value, ast.Name)
                and node.value.id == "request"
            ):
                return [("\x00", ())]
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr == "format"
                or isinstance(node, ast.BinOp)
                and isinstance(node.op, ast.Mod)
            ):
                self.issues["violations"].append(
                    f"{self.path}:{node.lineno} external SQL formatting"
                )
            self.issues["gaps"].append(
                f"{self.path}:{node.lineno} opaque SQL expression {expr}"
            )
            return []
        options = [self.expand(part, seen) for part in parts]
        return [
            ("".join(x[0] for x in combo), sum((x[1] for x in combo), ()))
            for combo in itertools.product(*options)
        ]


def extract(plan):
    result = {"links": [], "violations": [], "gaps": []}
    try:
        routes = participants(result)
    except (
        subprocess.SubprocessError,
        OSError,
        KeyError,
        TypeError,
        ValueError,
    ) as error:
        result["gaps"].append(f"unavailable registration: {type(error).__name__}")
        routes = defaultdict(set)
    for path in sorted(Path("src").rglob("*.py")):
        source = ast.parse(path.read_text())
        bindings = Bindings(source)
        shared = path == Path("src/library/shared/postgres.py")
        parent = {c: n for n in ast.walk(source) for c in ast.iter_child_nodes(n)}

        def enclosing(node, kinds, parent=parent):
            while node in parent:
                node = parent[node]
                if isinstance(node, kinds):
                    return node
            return None

        for call in ast.walk(source):
            if isinstance(call, ast.alias) and call.name == "*":
                result["gaps"].append(f"{path}:{call.lineno} wildcard bindings")
            if isinstance(call, ast.NamedExpr) and enclosing(call, ast.GeneratorExp):
                result["gaps"].append(f"{path}:{call.lineno} deferred assignment")
            if (
                isinstance(call, ast.Attribute)
                and call.attr in SINKS
                and getattr(parent.get(call), "func", None) is not call
            ):
                result["gaps"].append(f"{path}:{call.lineno} escaped SQL method")
            if not isinstance(call, ast.Call):
                continue
            name = ast.unparse(call.func)
            location = f"{path}:{call.lineno}"
            if (
                name in ("getattr", "eval", "exec", "globals", "locals", "vars")
                or name.startswith("self.sql.")
                and name.split(".")[-1] not in SINKS
            ):
                result["gaps"].append(location + " dynamic dispatch")
            if not isinstance(call.func, ast.Attribute) or call.func.attr not in SINKS:
                continue
            fn = enclosing(call, (ast.FunctionDef, ast.AsyncFunctionDef))
            cls = enclosing(call, ast.ClassDef)
            if (
                shared
                and cls
                and cls.name == "Statements"
                and name in ("self._connection.fetchrow", "self._connection.execute")
                and ast.unparse(call.args[0]) == "sql"
            ):
                continue
            actor = (
                path.parts[3]
                if path.is_relative_to(ROOT)
                and len(path.parts) > 5
                and path.parts[4] == "infrastructure"
                else None
            )
            outer = enclosing(fn, (ast.FunctionDef, ast.AsyncFunctionDef))
            function = (
                cls.name + "." if cls else (outer.name + ".<locals>." if outer else "")
            ) + (fn.name if fn else "")
            operations = sorted(routes[str(path), function, fn.lineno]) if fn else []
            if not operations or not actor:
                result["gaps"].append(location + " unresolved operation or actor")
            if (
                not call.args
                or call.keywords
                or any(isinstance(a, ast.Starred) for a in call.args)
            ):
                result["gaps"].append(location + " unsupported bind list")
                continue
            templates = Templates(path, plan, result, bindings)
            for sql, files in templates.expand(call.args[0]):
                args = [ast.unparse(a) for a in call.args[1:]]
                if "\x00" in sql:
                    # Only a complete scalar in a comparison or VALUES can be normalized.
                    if (
                        re.search(r"(?i)(?:FROM|INTO|UPDATE|JOIN|TABLE)\s+\S*\x00", sql)
                        or sql == "\x00"
                    ):
                        result["gaps"].append(
                            location + " unbounded identifier or statement"
                        )
                        continue
                    result["violations"].append(
                        location + " interpolated external value"
                    )
                    sql = sql.replace("'\x00'", "\x00")
                    while "\x00" in sql:
                        args.append("unsafe interpolation")
                        sql = sql.replace("\x00", f"${len(args)}", 1)
                for operation in operations or [None]:
                    result["links"].append(
                        {
                            "operation": operation,
                            "actor": actor,
                            "sql": sql,
                            "args": args,
                            "site": {
                                "path": str(path),
                                "line": call.lineno,
                                "end": call.end_lineno,
                                "column": call.col_offset,
                                "function": function,
                                "method": name,
                            },
                            "files": {f: plan["sources"][f] for f in files},
                        }
                    )
    if not result["links"]:
        result["gaps"].append("missing SQL inventory")
    return result
