"""Enumerate supported SQL expressions without importing the candidate."""

import ast
import itertools
import re
from pathlib import Path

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
OPERATION = "POST /loans"
ROOT = Path("src/library/modules")


class Templates:
    def __init__(self, path, plan, issues):
        self.path = path
        self.sources = plan["sources"]
        self.issues = issues
        self.names = {}
        self.uncertain = set()

    def expand(self, node, seen=()):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            return [(node.value, ())]
        if isinstance(node, ast.Name) and node.id in self.uncertain:
            self.issues["gaps"].append(
                f"{self.path}:{node.lineno} mutated or shadowed SQL name {node.id}"
            )
        if isinstance(node, ast.Name) and node.id in self.names and node.id not in seen:
            return [
                item
                for value in self.names[node.id]
                for item in self.expand(value, (*seen, node.id))
            ]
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
            if match and not self.uncertain.intersection(("Path", "__file__")):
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
                    and node.value.id in self.names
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
    # Infer repository method names from application port calls for this operation.
    application = ROOT / "lending/application/issue.py"
    methods = {
        n.func.attr
        for n in ast.walk(ast.parse(application.read_text()))
        if isinstance(n, ast.Call)
        and isinstance(n.func, ast.Attribute)
        and ast.unparse(n.func.value) == "loans"
    }
    for path in sorted(Path("src").rglob("*.py")):
        source = ast.parse(path.read_text())
        shared = path == Path("src/library/shared/postgres.py")
        parent = {c: n for n in ast.walk(source) for c in ast.iter_child_nodes(n)}

        def enclosing(node, kinds, parent=parent):
            while node in parent:
                node = parent[node]
                if isinstance(node, kinds):
                    return node
            return None

        for call in ast.walk(source):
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
                name in ("getattr", "eval", "exec")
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
            operation = (
                OPERATION
                if actor == "lending"
                and cls
                and cls.name == "Repository"
                and fn
                and fn.name in methods
                else None
            )
            if not operation or not actor:
                result["gaps"].append(location + " unresolved operation or actor")
            if (
                not call.args
                or call.keywords
                or any(isinstance(a, ast.Starred) for a in call.args)
            ):
                result["gaps"].append(location + " unsupported bind list")
                continue
            templates = Templates(path, plan, result)
            # Accept a closed definition in the block containing the call.
            cursor = call
            blocks = []
            while cursor in parent:
                container = parent[cursor]
                blocks.extend(
                    seq
                    for _, seq in ast.iter_fields(container)
                    if isinstance(seq, list) and cursor in seq
                )
                cursor = container
            for ref in ast.walk(source):
                if enclosing(ref, (ast.FunctionDef, ast.AsyncFunctionDef)) not in (
                    None,
                    fn,
                ):
                    continue
                if isinstance(ref, ast.arg):
                    templates.uncertain.add(ref.arg)
                elif isinstance(ref, ast.Name) and isinstance(
                    ref.ctx, (ast.Store, ast.Del)
                ):
                    assignment = parent[ref]
                    if not isinstance(
                        assignment, (ast.Assign, ast.AnnAssign)
                    ) or not any(assignment in block for block in blocks):
                        templates.uncertain.add(ref.id)
                elif isinstance(ref, ast.alias):
                    alias = ref.asname or ref.name.split(".")[0]
                    if (
                        alias != "Path"
                        or not isinstance(parent[ref], ast.ImportFrom)
                        or parent[ref].module != "pathlib"
                        or ref.name != "Path"
                    ):
                        templates.uncertain.add(alias)
                elif isinstance(
                    ref,
                    (
                        ast.ExceptHandler,
                        ast.MatchAs,
                        ast.MatchStar,
                        ast.ClassDef,
                        ast.FunctionDef,
                        ast.AsyncFunctionDef,
                    ),
                ):
                    templates.uncertain.add(ref.name)
            for assign in ast.walk(source):
                if (
                    not isinstance(assign, (ast.Assign, ast.AnnAssign))
                    or assign.lineno >= call.lineno
                    or enclosing(assign, (ast.FunctionDef, ast.AsyncFunctionDef))
                    not in (None, fn)
                ):
                    continue
                for target in (
                    assign.targets
                    if isinstance(assign, ast.Assign)
                    else [assign.target]
                ):
                    if isinstance(target, ast.Name) and assign.value:
                        if target.id in templates.names or target.id in (
                            "Path",
                            "__file__",
                        ):
                            templates.uncertain.add(target.id)
                        templates.names.setdefault(target.id, []).append(assign.value)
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
                            "function": (cls.name + "." if cls else "")
                            + (fn.name if fn else ""),
                            "method": name,
                        },
                        "files": {f: plan["sources"][f] for f in files},
                    }
                )
    if not result["links"]:
        result["gaps"].append("missing SQL inventory")
    return result
