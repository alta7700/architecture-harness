from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from ..domain.issuance import Facts, Refusal, decide


@dataclass(frozen=True)
class Request:
    reader: str
    key: str
    copy_id: str


@dataclass(frozen=True)
class Receipt:
    loan_id: int
    reader: str
    copy_id: str
    issued_at: datetime


@dataclass(frozen=True)
class Attempt:
    reader: str
    operation: str
    key: str
    copy_id: str
    receipt: Receipt


class Unconfirmed(Exception):
    """Retry with the same authenticated request."""


class Loans(Protocol):
    async def claim(self, request: Request) -> bool: ...
    async def previous(self, request: Request) -> Attempt | None: ...
    async def protect(self, request: Request) -> Facts: ...
    async def issue(self, request: Request) -> Receipt: ...
    async def complete(self, request: Request, receipt: Receipt) -> None: ...
    async def record_event(self, request: Request, receipt: Receipt) -> None: ...


type Outcome = Receipt | Refusal
type Work = Callable[[Loans], Awaitable[Outcome]]
type UnitOfWork = Callable[[Work, Callable[[Outcome], bool]], Awaitable[Outcome]]
type Handler = Callable[[Request], Awaitable[Outcome]]


def recover(request: Request, attempt: Attempt | None) -> Outcome:
    if attempt is None or (attempt.reader, attempt.operation, attempt.key) != (
        request.reader,
        "issue",
        request.key,
    ):
        raise Unconfirmed
    if attempt.copy_id != request.copy_id:
        return Refusal.KEY_CONFLICT
    if (attempt.receipt.reader, attempt.receipt.copy_id) != (request.reader, request.copy_id):
        raise Unconfirmed
    return attempt.receipt


def issue_handler(run: UnitOfWork) -> Handler:
    async def handle(request: Request) -> Outcome:
        async def issue(loans: Loans) -> Outcome:
            if not await loans.claim(request):
                return recover(request, await loans.previous(request))
            refusal = decide(await loans.protect(request))
            if refusal is not None:
                return refusal
            receipt = await loans.issue(request)
            await loans.complete(request, receipt)
            await loans.record_event(request, receipt)
            return receipt

        return await run(issue, lambda outcome: isinstance(outcome, Receipt))

    return handle
