from collections.abc import Callable
from datetime import UTC, datetime

import pytest

from library.modules.lending.application.issue import (
    Attempt,
    Outcome,
    Receipt,
    Request,
    Unconfirmed,
    Work,
)
from library.modules.lending.domain.issuance import Facts, Refusal
from library.modules.lending.public import lending

request = Request("ada", "first", "book")
receipt = Receipt(1, "ada", "book", datetime(2026, 1, 1, tzinfo=UTC))


class Fake:
    eligible = True
    claimed = True
    saved: Attempt | None = None

    def __init__(self) -> None:
        self.calls: list[str] = []

    async def run(self, work: Work, commit: Callable[[Outcome], bool]) -> Outcome:
        result = await work(self)
        self.calls.append("commit" if commit(result) else "rollback")
        return result

    async def claim(self, request: Request) -> bool:
        self.calls.append("claim")
        return self.claimed

    async def previous(self, request: Request) -> Attempt | None:
        self.calls.append("previous")
        return self.saved

    async def protect(self, request: Request) -> Facts:
        self.calls.append("protect")
        return Facts(self.eligible, True, False)

    async def issue(self, request: Request) -> Receipt:
        self.calls.append("issue")
        return receipt

    async def complete(self, request: Request, receipt: Receipt) -> None:
        self.calls.append("complete")

    async def record_event(self, request: Request, receipt: Receipt) -> None:
        self.calls.append("outbox")


async def test_decision_controls_completion() -> None:
    ports = Fake()
    handle = lending(ports.run)
    assert await handle(request) == receipt
    assert ports.calls == ["claim", "protect", "issue", "complete", "outbox", "commit"]
    ports.calls.clear()
    ports.eligible = False
    assert await handle(request) == Refusal.INELIGIBLE
    assert ports.calls == ["claim", "protect", "rollback"]


async def test_recovery_precedes_current_state() -> None:
    ports = Fake()
    ports.claimed = ports.eligible = False
    handle = lending(ports.run)
    with pytest.raises(Unconfirmed):
        await handle(request)
    ports.saved = Attempt("ada", "issue", "first", "book", receipt)
    assert await handle(request) == receipt
    assert await handle(Request("ada", "first", "other")) == Refusal.KEY_CONFLICT
    with pytest.raises(Unconfirmed):
        await handle(Request("ben", "first", "book"))
    assert "protect" not in ports.calls
    assert "issue" not in ports.calls
