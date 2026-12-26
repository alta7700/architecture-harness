"""Single-use loopback fault injectors for the disposable, non-TLS fixture only."""

import asyncio
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

import httpx
import pytest


async def frame(reader: asyncio.StreamReader, *, startup: bool = False) -> bytes:
    kind = b"" if startup else await reader.readexactly(1)
    size = await reader.readexactly(4)
    return kind + size + await reader.readexactly(int.from_bytes(size, "big") - 4)


async def pipe(source: asyncio.StreamReader, destination: asyncio.StreamWriter) -> None:
    try:
        while chunk := await source.read(65536):
            destination.write(chunk)
            await destination.drain()
    finally:
        destination.close()


class CommitLink:
    def __init__(self, *, hold: bool = False) -> None:
        self.used = False
        self.hold = hold
        self.release: asyncio.Future[bool] = asyncio.get_running_loop().create_future()
        self.result: asyncio.Future[str] = asyncio.get_running_loop().create_future()
        self.pid: int | None = None

    @asynccontextmanager
    async def listen(self) -> AsyncIterator[str]:
        dsn = os.environ["DATABASE_URL"]
        port = urlsplit(dsn).port
        assert port
        async with await asyncio.start_server(self.connect, "127.0.0.1", 0) as listener:
            local = listener.sockets[0].getsockname()[1]
            try:
                yield dsn.replace(f":{port}/", f":{local}/")
            finally:
                if self.hold and not self.release.done():
                    self.release.set_result(False)

    async def connect(self, driver: asyncio.StreamReader, client: asyncio.StreamWriter) -> None:
        database, server = await asyncio.open_connection("127.0.0.1", int(os.environ["PGPORT"]))
        # asyncpg replenishes the pool after the driver disconnects. Preserve
        # the identity and outcome of the first session across replacements.
        if self.used:
            await asyncio.gather(pipe(driver, server), pipe(database, client))
            return
        self.used = True
        try:
            server.write(await frame(driver, startup=True))
            async with asyncio.TaskGroup() as group:
                group.create_task(self.forward(driver, client, server))
                while True:
                    message = await frame(database)
                    if message.startswith(b"K"):
                        self.pid = int.from_bytes(message[5:9], "big")
                    if message[0:1] == b"C" and message[5:] in {b"COMMIT\x00", b"ROLLBACK\x00"}:
                        ready = await frame(database)
                        assert ready[:1] == b"Z" and ready[5:] == b"I"
                        self.result.set_result(message[5:-1].decode("ascii"))
                        break
                    client.write(message)
                    await client.drain()
        except (ExceptionGroup, OSError, EOFError, AssertionError) as error:
            if not self.result.done():
                self.result.set_exception(error)
        finally:
            client.close()
            server.close()

    async def forward(
        self,
        driver: asyncio.StreamReader,
        client: asyncio.StreamWriter,
        server: asyncio.StreamWriter,
    ) -> None:
        while True:
            message = await frame(driver)
            commit = message[:1] == b"Q" and message[5:] == b"COMMIT;\x00"
            if commit and self.hold:
                # Close only the driver's leg. PostgreSQL still owns the live transaction.
                client.close()
                if not await self.release:
                    query = b"ROLLBACK;\x00"
                    message = b"Q" + (len(query) + 4).to_bytes(4, "big") + query
            server.write(message)
            await server.drain()
            if commit:
                return


async def drop_http(api: httpx.AsyncClient) -> httpx.Response:
    """Forward request bytes, retain the actual response and close before byte one."""
    captured: asyncio.Future[httpx.Response] = asyncio.get_running_loop().create_future()

    async def relay(reader: asyncio.StreamReader, client: asyncio.StreamWriter) -> None:
        upstream, server = await asyncio.open_connection("127.0.0.1", api.base_url.port)
        try:
            request = await reader.readuntil(b"\r\n\r\n")
            headers = httpx.Headers(
                {k: v for line in request.split(b"\r\n")[1:-2] for k, v in [line.split(b": ", 1)]}
            )
            server.write(request + await reader.readexactly(int(headers["content-length"])))
            await server.drain()
            response = await upstream.readuntil(b"\r\n\r\n")
            lines = response.split(b"\r\n")
            assert lines[0].startswith(b"HTTP/1.1 201 ")
            headers = httpx.Headers(
                {k: v for line in lines[1:-2] for k, v in [line.split(b": ", 1)]}
            )
            body = await upstream.readexactly(int(headers["content-length"]))
            captured.set_result(httpx.Response(201, content=body))
        except (OSError, EOFError, AssertionError, ValueError, KeyError) as error:
            captured.set_exception(error)
        finally:
            server.close()
            client.close()

    from .support import issue

    async with await asyncio.start_server(relay, "127.0.0.1", 0) as listener:
        local = listener.sockets[0].getsockname()[1]
        async with httpx.AsyncClient(
            base_url=f"http://127.0.0.1:{local}", trust_env=False
        ) as downstream:
            with pytest.raises(httpx.RemoteProtocolError, match="without sending a response"):
                await issue(downstream)
        return await asyncio.wait_for(captured, 3)
