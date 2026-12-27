"""Isolated loopback target. Record code objects reached during each HTTP dispatch."""

import asyncio
import importlib
import inspect
import json
import socket
import sys
from pathlib import Path

import uvicorn
from fastapi.routing import APIRoute, iter_route_contexts

ROOT = Path.cwd()
sys.path.insert(0, str(ROOT))


def site(code):
    return {
        "path": str(Path(code.co_filename).relative_to(ROOT)),
        "line": code.co_firstlineno,
        "name": code.co_qualname,
    }


def participants(endpoint):
    """Follow actual captured functions and their injected factories without calling them."""
    seen = set()

    def walk(value, repository=False):
        if not (inspect.isfunction(value) or inspect.isclass(value)):
            return
        if value in seen or not (value.__module__ or "").startswith("library."):
            return
        seen.add(value)
        if inspect.isclass(value):
            for method in vars(value).values():
                if inspect.isfunction(method):
                    yield from walk(method, True)
            return
        code = value.__code__
        if not code.co_filename.startswith(str(ROOT) + "/"):
            return
        yield dict(site(code), repository=repository)
        refs = inspect.getclosurevars(value)
        for name, target in sorted({**refs.globals, **refs.nonlocals}.items()):
            yield from walk(target)

    return list(walk(endpoint))


def registrations(app):
    routes = []
    for route in iter_route_contexts(app.routes):
        endpoint = route.endpoint
        if not isinstance(route.original_route, APIRoute):
            if getattr(
                endpoint, "__module__", ""
            ) == "fastapi.applications" and route.path in {
                "/docs",
                "/docs/oauth2-redirect",
                "/redoc",
                "/openapi.json",
            }:
                continue
            routes.append({"unsupported": str(route.path)})
            continue
        captures = inspect.getclosurevars(endpoint).nonlocals
        for method in sorted(route.methods):
            routes.append(
                {
                    "operation": method + " " + route.path,
                    "published": route.include_in_schema,
                    "endpoint": site(endpoint.__code__),
                    "participants": participants(endpoint),
                    "bindings": {
                        k: site(v.__code__)
                        for k, v in captures.items()
                        if inspect.isfunction(v)
                        and v.__code__.co_filename.startswith(str(ROOT) + "/")
                    },
                }
            )
    return routes


async def serve():
    factory = importlib.import_module(sys.argv[2] + ".app.bootstrap.server")
    app = factory.create_app()
    if sys.argv[1] == "inventory":
        print(
            json.dumps({"registrations": registrations(app), "schema": app.openapi()})
        )
        return

    async def traced(scope, receive, send):
        if scope["type"] != "http":
            return await app(scope, receive, send)
        calls = {}

        def observe(frame, event, arg):
            code = frame.f_code
            if event == "call" and code.co_filename.startswith(str(ROOT) + "/"):
                calls[code] = site(code)

        sys.setprofile(observe)
        try:
            await app(scope, receive, send)
        finally:
            sys.setprofile(None)
            print(
                json.dumps(
                    {
                        "operation": scope["method"]
                        + " "
                        + getattr(scope.get("route"), "path", scope["path"]),
                        "wirePath": scope["path"],
                        "registrations": registrations(app),
                        "calls": list(calls.values()),
                    }
                ),
                flush=True,
            )

    sock = socket.socket(fileno=int(sys.argv[1]))
    config = uvicorn.Config(
        traced, interface="asgi3", lifespan="on", log_level="warning"
    )
    await uvicorn.Server(config).serve(sockets=[sock])


asyncio.run(serve())
