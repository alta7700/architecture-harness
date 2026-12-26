"""Reaching definitions for SQL expression names, without importing candidate code.

A state maps a name to its possible defining expressions. None marks an
unresolved binding. Reads belong to expression nodes, so copying a value
does not make the copy follow subsequent rebindings of the original.
"""

import ast
from collections import defaultdict

FUNCTIONS = (ast.FunctionDef, ast.AsyncFunctionDef)
UNKNOWN = frozenset({None})
FILE = object()
PATH = object()


def local_nodes(nodes):
    for node in nodes:
        yield node
        # Defaults, decorators and class bases run in the defining scope.
        if isinstance(node, (*FUNCTIONS, ast.Lambda)):
            yield from local_nodes(getattr(node, "decorator_list", ()))
            yield from local_nodes(node.args.defaults)
            yield from local_nodes(d for d in node.args.kw_defaults if d)
        elif isinstance(node, ast.ClassDef):
            yield from local_nodes([*node.bases, *node.keywords, *node.decorator_list])
        else:
            yield from local_nodes(ast.iter_child_nodes(node))


def writes(node):
    if isinstance(node, ast.Name) and isinstance(node.ctx, (ast.Store, ast.Del)):
        yield node.id
    elif isinstance(node, ast.alias):
        yield node.asname or node.name.split(".")[0]
    elif isinstance(
        node, (ast.ExceptHandler, ast.MatchAs, ast.MatchStar, ast.ClassDef, *FUNCTIONS)
    ):
        if node.name:
            yield node.name
    elif isinstance(node, ast.MatchMapping) and node.rest:
        yield node.rest
    elif isinstance(node, ast.arg):
        yield node.arg


def join(left, right):
    return {
        k: left.get(k, UNKNOWN) | right.get(k, UNKNOWN)
        for k in left.keys() | right.keys()
    }


def assigned(nodes, key):
    for node in nodes:
        if isinstance(node, (ast.Assign, ast.AnnAssign)) and node.value is not None:
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            if any(isinstance(t, ast.Name) and t.id == key for t in targets):
                yield node.value


class Bindings:
    def __init__(self, tree):
        self.reads = defaultdict(set)
        self.globals = defaultdict(set)
        self.closures = defaultdict(lambda: defaultdict(set))
        self.enclosing = {}
        self.locals = {}
        self.indirect(tree, [])
        # Function bodies execute after module initialization. A class body
        # does not provide lexical locals to its methods.
        self.ambient = self.globals
        module = self.block(tree.body, {"__file__": frozenset({FILE})})
        for fn, local in self.locals.items():
            env = module | dict.fromkeys(local | self.enclosing[fn], UNKNOWN)
            self.ambient = {
                key: values
                for key, values in self.globals.items()
                if key not in local and key not in self.enclosing[fn]
            }
            self.ambient.update(self.closures[fn])
            self.block(fn.body, env)

    def indirect(self, tree, outer):
        for child in local_nodes(tree.body):
            if not isinstance(child, (*FUNCTIONS, ast.ClassDef)):
                continue
            nodes = list(local_nodes(child.body))
            declared = set()
            globals_ = set()
            for decl in nodes:
                if not isinstance(decl, (ast.Global, ast.Nonlocal)):
                    continue
                declared.update(decl.names)
                for key in decl.names:
                    if isinstance(decl, ast.Global):
                        globals_.add(key)
                        target = self.globals
                    else:
                        # Nonlocal writes affect only the nearest binding.
                        owner = next(
                            f for f in reversed(outer) if key in self.locals[f]
                        )
                        target = self.closures[owner]
                    # Keep known effects even when writer order is unknown.
                    target[key].add(None)
                    target[key].update(assigned(nodes, key))
            if isinstance(child, FUNCTIONS):
                args = [
                    n
                    for n in ast.iter_child_nodes(child.args)
                    if isinstance(n, ast.arg)
                ]
                self.enclosing[child] = (
                    set().union(*(self.locals[f] for f in outer)) - globals_
                )
                self.locals[child] = {
                    key for n in [*args, *nodes] for key in writes(n)
                } - declared
                self.indirect(child, [*outer, child])
            else:
                self.indirect(child, outer)

    def observe(self, node, env):
        nodes = list(local_nodes([node]))
        # Unsupported assignments (including unpacking, :=, match, += and
        # exception targets) cannot silently leave the previous value intact.
        for ref in nodes:
            for key in writes(ref):
                env[key] = env.get(key, UNKNOWN) | UNKNOWN
        for ref in nodes:
            if isinstance(ref, ast.GeneratorExp):
                # Generator evaluation can follow later assignments.
                for inner in local_nodes([ref]):
                    if isinstance(inner, ast.Name) and isinstance(inner.ctx, ast.Load):
                        self.reads[inner].add(None)
            if isinstance(ref, ast.Name) and isinstance(ref.ctx, ast.Load):
                self.reads[ref].update(env.get(ref.id, UNKNOWN))
                self.reads[ref].update(self.ambient.get(ref.id, ()))

    def loop(self, node, env):
        def iteration(state):
            if isinstance(node, ast.While):
                self.observe(node.test, state)
            else:
                self.observe(node.target, state)
            return self.block(node.body, state)

        if not isinstance(node, ast.While):
            self.observe(node.iter, env)
        # A short literal iterable has a known trip count. Otherwise compute
        # the least fixed point over the finite set of definition sites.
        literal = (
            isinstance(node, ast.For)
            and isinstance(node.iter, (ast.List, ast.Tuple))
            and not any(isinstance(e, ast.Starred) for e in node.iter.elts)
        )
        if any(
            isinstance(x, (ast.Break, ast.Continue, ast.Return, ast.Raise))
            for x in local_nodes(node.body)
        ):
            self.observe(node, env)
            return env
        if literal and len(node.iter.elts) <= 16:
            for _ in node.iter.elts:
                env = iteration(env)
        else:
            while True:
                changed = join(env, iteration(env.copy()))
                if changed == env:
                    break
                env = changed
        return self.block(node.orelse, env)

    def block(self, body, env):
        for stmt in body:
            if isinstance(stmt, (ast.Assign, ast.AnnAssign)) and stmt.value is not None:
                self.observe(stmt.value, env)
                targets = (
                    stmt.targets if isinstance(stmt, ast.Assign) else [stmt.target]
                )
                for target in targets:
                    if isinstance(target, ast.Name):
                        env[target.id] = frozenset({stmt.value})
                    else:
                        self.observe(target, env)
            elif isinstance(stmt, ast.If):
                self.observe(stmt.test, env)
                env = join(
                    self.block(stmt.body, env.copy()),
                    self.block(stmt.orelse, env.copy()),
                )
            elif isinstance(stmt, (ast.For, ast.AsyncFor, ast.While)):
                env = self.loop(stmt, env)
            elif (
                isinstance(stmt, ast.ImportFrom)
                and stmt.module == "pathlib"
                and stmt.level == 0
            ):
                for alias in stmt.names:
                    env[alias.asname or alias.name] = (
                        frozenset({PATH}) if alias.name == "Path" else UNKNOWN
                    )
            else:
                self.observe(stmt, env)
        return env
