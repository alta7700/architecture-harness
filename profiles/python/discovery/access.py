"""Follow simple assignments to a public import or an indirect presentation call."""

import ast
from collections import defaultdict

RESTRICTED = {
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


def assignments(tree):
    for node in ast.walk(tree):
        if isinstance(node, (ast.Assign, ast.AnnAssign, ast.NamedExpr)) and node.value:
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            for target in targets:
                if isinstance(target, ast.Name):
                    yield target.id, node.value


def qualified_access(tree, edge, gaps):
    """Return member uses of a module imported directly or through a package."""
    names = {edge["binding"]}
    aliases = list(assignments(tree))
    while True:
        more = {key for key, value in aliases if ast.unparse(value) in names} - names
        if not more:
            break
        names.update(more)
    for node in ast.walk(tree):
        if isinstance(node, ast.Attribute) and ast.unparse(node.value) in names:
            yield node, node.attr
        if (
            isinstance(node, ast.Call)
            and ast.unparse(node.func) == "getattr"
            and len(node.args) > 1
            and ast.unparse(node.args[0]) in names
        ):
            if isinstance(node.args[1], ast.Constant) and isinstance(
                node.args[1].value, str
            ):
                yield node, node.args[1].value
            else:
                gaps.append(edge["location"] + " dynamic public member")


def check_exports(trees, edges, exports, classify, issues, gaps):
    by_source = defaultdict(list)
    aliases = defaultdict(dict)
    for i, edge in enumerate(edges):
        by_source[edge["source"], edge["binding"]].append(i)
    for module, tree in trees.items():
        for statement in tree.body:
            if isinstance(statement, (ast.Assign, ast.AnnAssign)) and statement.value:
                for key, value in assignments(statement):
                    aliases[module][key] = ast.unparse(value)
                    exports[module][key] = statement.lineno

    def origin(module, symbol, seen):
        if (module, symbol) in seen:
            return
        seen.add((module, symbol))
        if symbol in aliases[module]:
            yield from origin(module, aliases[module][symbol], seen)
        for i in by_source[module, symbol]:
            yield i
            other = edges[i]
            if other["symbol"]:
                yield from origin(other["target"], other["symbol"], seen)

    def check(use):
        module, symbol, site = use["target"], use["symbol"], use["location"]
        hops = use["reexports"] = list(origin(module, symbol, set()))
        use["exportLine"] = exports.get(module, {}).get(symbol)
        if not use["exportLine"]:
            gaps.append(site + " unresolved public symbol " + symbol)
        if symbol.startswith("_"):
            issues.append(
                {"location": site, "reason": "private entry " + module + "." + symbol}
            )
        for i in hops:
            other = edges[i]
            if classify(other["target"])[1] in {"infrastructure", "presentation"}:
                issues.append(
                    {
                        "location": site,
                        "reason": "private adapter re-export via " + other["location"],
                    }
                )
            elif classify(use["source"])[1] == "bootstrap" and not use["guard"]:
                issues.append(
                    {
                        "location": site,
                        "reason": "bootstrap bypasses public factory via "
                        + other["location"],
                    }
                )

    uses = []
    for i, edge in enumerate(edges):
        if not edge["target"].endswith(".public"):
            continue
        if edge["symbol"]:
            check(edge)
            continue
        for node, symbol in qualified_access(trees[edge["source"]], edge, gaps):
            use = {
                "source": edge["source"],
                "target": edge["target"],
                "symbol": symbol,
                "guard": edge["guard"],
                "import": i,
                "expression": ast.unparse(node),
                "location": edge["location"].rsplit(":", 1)[0] + ":" + str(node.lineno),
            }
            check(use)
            uses.append(use)
    return uses


def presentation(tree, path, issues, gaps):
    """Keep dynamic origins scoped to the function that can invoke them."""

    def inspect(scope, inherited):
        nodes = []
        nested = []
        pending = list(scope.body)
        while pending:
            node = pending.pop()
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                nested.append(node)
            else:
                nodes.append(node)
                pending.extend(ast.iter_child_nodes(node))
        dynamic = dict(inherited)
        bindings = []
        for node in nodes:
            key = None
            if isinstance(node, ast.Attribute):
                key = node.attr
            elif isinstance(node, ast.Subscript) and isinstance(
                node.slice, ast.Constant
            ):
                key = node.slice.value
            elif isinstance(node, ast.Call):
                name = ast.unparse(node.func)
                if name == "getattr" or name.endswith(".get"):
                    index = 1 if name == "getattr" else 0
                    if len(node.args) > index and isinstance(
                        node.args[index], ast.Constant
                    ):
                        key = node.args[index].value
            if key in RESTRICTED:
                issues.append(
                    {
                        "location": f"{path}:{node.lineno}",
                        "reason": "presentation access to " + key,
                    }
                )
                if not isinstance(node, ast.Attribute):
                    gaps.append(
                        f"{path}:{node.lineno} unresolved container lookup {key}"
                    )
            if isinstance(node, (ast.Assign, ast.NamedExpr, ast.AnnAssign)):
                bindings.extend(assignments(node))
        # Propagate aliases even when their uses appear before a local definition.
        for _ in range(len(bindings) + 1):
            size = len(dynamic)
            for name, value in bindings:
                if isinstance(value, (ast.Subscript, ast.Call, ast.IfExp)):
                    dynamic[name] = value
                elif isinstance(value, ast.Name) and value.id in dynamic:
                    dynamic[name] = dynamic[value.id]
            if size == len(dynamic):
                break
        for node in nodes:
            if isinstance(node, ast.Call):
                target = ast.unparse(node.func)
                base = target.split(".")[0]
                if base in dynamic and (
                    base == target or isinstance(dynamic[base], ast.Subscript)
                ):
                    value = dynamic[base]
                    gaps.append(
                        f"{path}:{node.lineno} unresolved dispatch {target} from {value.lineno} {ast.unparse(value)}"
                    )
        for child in nested:
            inspect(child, dynamic)

    inspect(tree, {})
