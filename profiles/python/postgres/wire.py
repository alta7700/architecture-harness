"""Parent-owned loopback probes. Never record authentication frames or cancel keys."""

import asyncio
import json
import socket
import sys
import time
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from inventory import INTENT
from reconcile import require

HERE = Path(__file__).resolve().parent
HOST = "127.0.0.1"


async def frame(reader, start=False):
    kind = b"" if start else await reader.readexactly(1)
    length = await reader.readexactly(4)
    return kind + length + await reader.readexactly(int.from_bytes(length, "big") - 4)


class Relay:
    def __init__(self, db, mode):
        self.db = db
        self.mode = mode
        self.streams = []
        self.hold = asyncio.Event()
        self.release = asyncio.Event()
        self.pending = set()

    async def connect(self, driver, client):
        self.pending.add(asyncio.current_task())
        record = {"tags": []}
        self.streams.append(record)
        upstream, server = await asyncio.open_connection(HOST, self.db.port)
        try:
            server.write(await frame(driver, True))

            async def send():
                while True:
                    data = await frame(driver)
                    if data[:1] == b"Q" and data[5:] == b"COMMIT;\0":
                        record["requested"] = time.monotonic_ns()
                        if self.mode in ("late", "abort", "hold"):
                            if self.mode != "hold":
                                client.close()
                            self.hold.set()
                            await self.release.wait()
                            record["released"] = time.monotonic_ns()
                            if self.mode == "abort":
                                query = b"ROLLBACK;\0"
                                data = (
                                    b"Q" + (len(query) + 4).to_bytes(4, "big") + query
                                )
                    server.write(data)
                    await server.drain()
                    if (
                        data[:1] == b"X"
                        or self.mode in ("abort", "late", "ack")
                        and "requested" in record
                    ):
                        return

            async with asyncio.TaskGroup() as group:
                writer = group.create_task(send())
                while True:
                    msg = await frame(upstream)
                    if msg[:1] == b"K":
                        record["pid"] = int.from_bytes(msg[5:9], "big")
                    if msg[:1] == b"C":
                        record["tags"].append(msg[5:-1].decode())
                    if msg[:1] == b"C" and msg[5:] in (b"COMMIT\0", b"ROLLBACK\0"):
                        ready = await frame(upstream)
                        require(
                            ready[:1] == b"Z" and ready[5:] == b"I", "server not idle"
                        )
                        record["confirmed"] = time.monotonic_ns()
                        if self.mode in ("late", "abort", "ack"):
                            record["dropped"] = True
                            break
                        client.write(msg)
                        msg = ready
                    client.write(msg)
                    await client.drain()
                writer.cancel()
        except (EOFError, OSError, ExceptionGroup):
            pass
        finally:
            server.close()
            client.close()
            self.pending.discard(asyncio.current_task())


def request(reader="ada", key="k", copy="book"):
    return {"reader": reader, "key": key, "copy": copy}


async def http(port, values, lose=False):
    for _ in range(250):
        try:
            reader, writer = await asyncio.open_connection(HOST, port)
            break
        except OSError:
            await asyncio.sleep(0.02)
    else:
        raise ValueError("service startup")
    body = json.dumps({"copy_id": values["copy"], "reader": "ada"})
    auth = (
        f"Authorization: Bearer sample-{values['reader'][0]}\r\n"
        if values["reader"]
        else ""
    )
    operation = values.get("operation", INTENT["issue"]["operation"])
    if "operation" in values:
        body = ""
    target = operation.replace("{loanId}", str(values.get("loan", ""))) + values.get(
        "query", ""
    )
    message = f"{target} HTTP/1.1\r\nHost: localhost\r\n{auth}Idempotency-Key: {values['key']}\r\nContent-Type: application/json\r\nContent-Length: {len(body)}\r\nConnection: close\r\n\r\n{body}"

    async def exchange(payload):
        writer.write(payload)
        await writer.drain()
        response = await reader.read()
        writer.close()
        return response

    if lose:
        # Forward the exact request. Close the downstream socket before byte one.
        captured = asyncio.get_running_loop().create_future()

        async def drop(downstream, client):
            try:
                data = await exchange(await downstream.readexactly(len(message)))
                captured.set_result(data)
            finally:
                client.close()

        async with await asyncio.start_server(drop, HOST, 0) as proxy:
            client, output = await asyncio.open_connection(
                HOST, proxy.sockets[0].getsockname()[1]
            )
            output.write(message.encode())
            await output.drain()
            delivered = await client.read()
            output.close()
            require(delivered == b"", "response bytes reached HTTP client")
            data = await captured
    else:
        data = await exchange(message.encode())
        delivered = data
    headers, body = data.split(b"\r\n\r\n", 1)
    status = int(headers.split()[1])
    try:
        reply = json.loads(body)
    except ValueError:
        reply = body.decode()
    return {
        "operation": operation,
        "request": values,
        "status": status,
        "body": reply,
        "received": time.monotonic_ns(),
        "client": None if not delivered else status,
        "delivered": len(delivered),
    }


@asynccontextmanager
async def service(db, values, mode="normal", gate=None, activity=None):
    relay = Relay(db, mode)
    async with await asyncio.start_server(relay.connect, HOST, 0) as listener:
        port = listener.sockets[0].getsockname()[1]
        with socket.socket() as sock:
            sock.bind((HOST, 0))
            web = sock.getsockname()[1]
            root = Path.cwd() / "src"
            policy = f"""(version 1)
(allow default)
(deny network*)
(allow network-outbound (remote ip "localhost:{port}"))
(allow network-inbound (local ip "localhost:{web}"))
(deny file-write*)
(deny file-read* (subpath "/Users"))
(deny file-read-data (require-all (subpath "/private/tmp") (require-not (subpath "{root}")) (require-not (subpath "{HERE}")) (require-not (subpath "{HERE.parent}/python"))))
(allow file-read* (subpath "{root}") (subpath "{HERE}") (subpath "{HERE.parent}/python"))
(deny file-read* (subpath "{db.work}"))
(deny process-fork)
(deny signal)
"""
            child = await asyncio.create_subprocess_exec(
                "sandbox-exec",
                "-p",
                policy,
                sys.executable,
                "-IB",
                HERE / "service.py",
                str(sock.fileno()),
                mode,
                *([json.dumps(activity)] if activity is not None else []),
                cwd=root,
                pass_fds=(sock.fileno(),),
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                env={"DATABASE_URL": db.url("borrower", port)},
            )
            sock.close()
            result = {"mode": mode, "process": child.pid, "streams": relay.streams}

            async def invoke():
                if gate:
                    await gate.wait()

                async def respond():
                    item = json.loads(await child.stdout.readline())
                    result["external"] = dict(item, observed=time.monotonic_ns())
                    child.stdin.write(b"unavailable\n")
                    await child.stdin.drain()

                if mode == "responder":
                    result["http"], _ = await asyncio.gather(
                        http(web, values), respond()
                    )
                else:
                    result["http"] = await http(web, values, mode == "http")
                result["trace"] = json.loads(await child.stdout.readline())
                return result

            task = asyncio.create_task(invoke())
            try:
                yield relay, task, result
            finally:
                relay.release.set()
                if not task.done():
                    task.cancel()
                with suppress(asyncio.CancelledError, Exception):
                    await task
                if child.returncode is None:
                    child.terminate()
                try:
                    await asyncio.wait_for(child.wait(), 5)
                except TimeoutError:
                    child.kill()
                    await child.wait()
                if relay.pending:
                    await asyncio.wait_for(asyncio.gather(*relay.pending), 3)


async def call(db, values, mode="normal", activity=None):
    async with service(db, values, mode, activity=activity) as (_, task, _):
        return await asyncio.wait_for(task, 12)
