"""Cross-check internal imports with Grimp and preserve AST symbol and guard provenance."""

import ast
import importlib.util
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "grimp"))
import grimp

PACKAGE = sys.argv[1] if len(sys.argv) > 1 else "library"
PERMITS = {
    "domain": {"domain"},
    "application": {"application", "domain"},
    "infrastructure": {"domain", "application", "infrastructure", "shared"},
    "presentation": {"domain", "application", "presentation"},
    "public": {"public", "domain", "application", "infrastructure", "presentation"},
    "shared": {"shared"},
    "bootstrap": {"shared", "public"},
}


def classify(module):
    parts = module.split(".")
    if parts[:2] == [PACKAGE, "modules"] and len(parts) >= 3:
        return parts[2], parts[3] if len(parts) > 3 else "package"
    if parts[:3] == [PACKAGE, "app", "bootstrap"]:
        return None, "bootstrap"
    if parts[:2] == [PACKAGE, "shared"]:
        return None, "shared"
    return None, "package"


def guards(tree):
    names = Counter()
    candidates = {}
    attribute_writes = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.alias):
            names[node.asname or node.name.split(".")[0]] += 1
        elif isinstance(node, ast.Attribute) and isinstance(
            node.ctx, (ast.Store, ast.Del)
        ):
            attribute_writes.add(ast.unparse(node))
        elif isinstance(node, ast.Name) and isinstance(node.ctx, (ast.Store, ast.Del)):
            names[node.id] += 1
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            names[node.name] += 1
        elif isinstance(node, ast.arg):
            names[node.arg] += 1
    for node in tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name == "typing":
                    name = alias.asname or "typing"
                    if names[name] == 1:
                        candidates[name + ".TYPE_CHECKING"] = node.lineno
        if (
            isinstance(node, ast.ImportFrom)
            and node.module == "typing"
            and not node.level
        ):
            for alias in node.names:
                name = alias.asname or alias.name
                if alias.name == "TYPE_CHECKING" and names[name] == 1:
                    candidates[name] = node.lineno
    return {
        item: ast.unparse(node.test)
        for node in tree.body
        if isinstance(node, ast.If)
        and ast.unparse(node.test) not in attribute_writes
        and candidates.get(ast.unparse(node.test), sys.maxsize) < node.lineno
        for item in node.body
        if isinstance(item, (ast.Import, ast.ImportFrom))
    }


def imports(node, package, modules):
    for alias in node.names:
        if isinstance(node, ast.Import):
            yield alias.name, None, alias.asname
        else:
            source = "." * node.level + (node.module or "")
            target = importlib.util.resolve_name(source, package)
            if target + "." + alias.name in modules:
                yield target + "." + alias.name, None, alias.asname
            else:
                yield target, alias.name, alias.asname


def cycles(edges):
    # Include complete witness chains for context cycles and cycles inside a package.
    for keys in [("owner", "context"), ("source", "target")]:
        yield from paths(edges, keys)


def paths(edges, keys):
    adj = defaultdict(list)
    for i, edge in enumerate(edges):
        src, dst = (edge[k] for k in keys)
        if src and dst and src != dst:
            adj[src].append((dst, i))
    visited = set()
    stack = {}
    chain = []

    def walk(src):
        if src in stack:
            yield chain[stack[src] :]
        elif src not in visited:
            visited.add(src)
            stack[src] = len(chain)
            for dst, i in adj.get(src, []):
                chain.append(i)
                yield from walk(dst)
                chain.pop()
            stack.pop(src)

    for src in adj:
        yield from walk(src)


def analyze():
    sys.path.append(str(Path("src").resolve()))
    modules = {}
    issues, gaps, edges, routes, functions, wiring = [], [], [], [], [], []
    for path in sorted(Path("src").rglob("*.py")):
        module = ".".join(path.relative_to("src").with_suffix("").parts).removesuffix(
            ".__init__"
        )
        if module in modules:
            gaps.append("Ambiguous module " + module)
        modules[module] = path
    try:
        if grimp.__version__ != "3.17":
            raise ValueError("Grimp version")
        graph = grimp.build_graph(
            PACKAGE, cache_dir=None, exclude_type_checking_imports=False
        )
        observed = {
            (src, dst, d["line_number"]): d
            for src in sorted(graph.modules)
            for dst in sorted(graph.find_modules_directly_imported_by(src))
            for d in graph.get_import_details(importer=src, imported=dst)
        }
        if set(graph.modules) != set(modules):
            gaps.append("Grimp package inventory differs from committed sources")
    except Exception as exc:  # noqa: BLE001 - preserve independent AST findings
        observed = {}
        gaps.append("Grimp failed: " + type(exc).__name__)
    seen = set()
    exports = {}
    handlers = []
    for src, path in modules.items():
        owner, layer = classify(src)
        package = src if path.name == "__init__.py" else src.rpartition(".")[0]
        try:
            tree = ast.parse(path.read_bytes())
        except SyntaxError as exc:
            gaps.append(f"{path}:{exc.lineno} invalid source")
            continue
        if layer not in PERMITS and (tree.body or path.name != "__init__.py"):
            gaps.append(f"{path}: unresolved layer")
        exports[src] = {
            node.name: node.lineno
            for node in tree.body
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
        }
        for statement in tree.body:
            if isinstance(statement, ast.ImportFrom):
                for alias in statement.names:
                    exports[src][alias.asname or alias.name] = statement.lineno
        if layer == "application":
            # Supported factory form returns one directly nested async handler.
            for factory in tree.body:
                if not isinstance(factory, ast.FunctionDef):
                    continue
                returned = {
                    ret.value.id
                    for ret in factory.body
                    if isinstance(ret, ast.Return) and isinstance(ret.value, ast.Name)
                }
                for fn in factory.body:
                    if isinstance(fn, ast.AsyncFunctionDef) and fn.name in returned:
                        handlers.append(
                            {
                                "path": str(path.relative_to("src")),
                                "name": factory.name + ".<locals>." + fn.name,
                                "line": fn.lineno,
                                "owner": owner,
                            }
                        )
        guarded = guards(tree)
        for node in ast.walk(tree):
            if not hasattr(node, "lineno"):
                continue
            location = f"{path}:{node.lineno}"

            def reject(reason, at=location):
                issues.append({"location": at, "reason": reason})

            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                functions.append(
                    {"path": str(path), "line": node.lineno, "name": node.name}
                )
                for decorator in node.decorator_list:
                    if isinstance(decorator, ast.Call) and isinstance(
                        decorator.func, ast.Attribute
                    ):
                        method = decorator.func.attr.upper()
                        if method in {"POST", "GET", "PUT", "PATCH", "DELETE"}:
                            if (
                                decorator.args
                                and isinstance(decorator.args[0], ast.Constant)
                                and isinstance(decorator.args[0].value, str)
                            ):
                                routes.append(
                                    {
                                        "path": str(path),
                                        "line": decorator.lineno,
                                        "name": node.name,
                                        "operation": method
                                        + " "
                                        + decorator.args[0].value,
                                        "owner": owner,
                                    }
                                )
                            else:
                                gaps.append(location + " unresolved route")
            if (
                isinstance(node, ast.Attribute)
                and layer == "presentation"
                and node.attr
                in {
                    "container",
                    "session",
                    "transaction",
                    "commit",
                    "rollback",
                    "pool",
                    "connection",
                    "uow",
                    "state",
                }
            ):
                reject("presentation access to " + node.attr)
            if isinstance(node, ast.Call):
                target = ast.unparse(node.func)
                if layer in {"bootstrap", "public"}:
                    wiring.append({"location": location, "call": ast.unparse(node)})
                if target.split(".")[-1] in {
                    "getattr",
                    "__import__",
                    "import_module",
                    "eval",
                    "exec",
                    "globals",
                    "locals",
                    "vars",
                } or isinstance(node.func, (ast.Subscript, ast.Call)):
                    gaps.append(location + " unresolved dispatch " + target)
                if (
                    target == "getattr"
                    and layer == "presentation"
                    and len(node.args) > 1
                    and isinstance(node.args[1], ast.Constant)
                    and node.args[1].value in {"commit", "container", "rollback"}
                ):
                    reject("presentation access to " + node.args[1].value)
            if (
                isinstance(node, ast.Await)
                and layer == "presentation"
                and not (
                    isinstance(node.value, ast.Call)
                    and isinstance(node.value.func, ast.Name)
                    and node.value.func.id == "handle"
                )
            ):
                gaps.append(location + " unresolved presentation dispatch")
            if not isinstance(node, (ast.Import, ast.ImportFrom)):
                continue
            try:
                targets = list(imports(node, package, modules))
            except ImportError:
                gaps.append(location + " invalid relative import")
                continue
            for dst, symbol, alias in targets:
                if symbol == "*":
                    gaps.append(location + " wildcard import")
                if dst.split(".")[0] != PACKAGE:
                    external = dst.split(".")[0]
                    if external not in sys.stdlib_module_names:
                        if external not in {
                            "asyncpg",
                            "fastapi",
                            "pydantic",
                            "uvicorn",
                        }:
                            gaps.append(location + " unsupported external " + dst)
                        if layer in {"domain", "application"} or (
                            external == "asyncpg" and layer == "presentation"
                        ):
                            reject("forbidden framework direction " + dst)
                    continue
                context, other = classify(dst)
                key = (src, dst, node.lineno)
                seen.add(key)
                if key not in observed or dst not in modules:
                    gaps.append(location + " unresolved internal import " + dst)
                edges.append(
                    {
                        "source": src,
                        "owner": owner,
                        "target": dst,
                        "context": context,
                        "symbol": symbol,
                        "alias": alias,
                        "guard": guarded.get(node),
                        "location": location,
                        "end": node.end_lineno,
                        "grimp": observed.get(key),
                    }
                )
                if other == "bootstrap":
                    reject(
                        "sibling bootstrap"
                        if layer == "bootstrap"
                        else "bootstrap dependency"
                    )
                elif context and context != owner:
                    if (
                        other != "public"
                        or not dst.endswith(".public")
                        or (symbol or "").startswith("_")
                    ):
                        reject("private entry " + dst)
                    if layer != "bootstrap" and (node not in guarded or not owner):
                        reject("runtime context dependency " + dst)
                elif other not in PERMITS.get(layer, set()):
                    reject(f"forbidden direction {layer} to {other}")
    for module in sorted(set(modules)):
        owner, layer = classify(module)
        if owner and f"{PACKAGE}.modules.{owner}.public" not in modules:
            gaps.append(f"{module}: missing public entry")
    for key in sorted(observed.keys() - seen):
        gaps.append("Unresolved Grimp edge " + str(key))
    for edge in edges:
        if edge["target"].endswith(".public") and edge["symbol"]:
            # Preserve the actual import behind a re-export, including aliases.
            hops = [
                i
                for i, other in enumerate(edges)
                if other["source"] == edge["target"]
                and (other["alias"] or other["symbol"]) == edge["symbol"]
            ]
            edge["reexports"] = hops
            if len(hops) > 1:
                gaps.append(edge["location"] + " ambiguous re-export")
            for i in hops:
                if classify(edges[i]["target"])[1] in {
                    "infrastructure",
                    "presentation",
                }:
                    issues.append(
                        {
                            "location": edge["location"],
                            "reason": "private adapter re-export via "
                            + edges[i]["location"],
                        }
                    )
            edge["exportLine"] = exports.get(edge["target"], {}).get(edge["symbol"])
            if not edge["exportLine"]:
                gaps.append(
                    edge["location"] + " unresolved public symbol " + edge["symbol"]
                )
    loops = list(cycles(edges))
    for loop in loops:
        issues.append(
            {
                "location": edges[loop[0]]["location"],
                "reason": "dependency cycle "
                + " -> ".join(edges[i]["location"] for i in loop),
            }
        )
    return {
        "version": 1,
        "tool": grimp.__version__,
        "files": sorted(map(str, modules.values())),
        "edges": edges,
        "cycles": loops,
        "issues": issues,
        "gaps": gaps,
        "routes": routes,
        "functions": functions,
        "wiring": wiring,
        "handlers": handlers,
    }


if __name__ == "__main__":
    print(json.dumps(analyze()))
