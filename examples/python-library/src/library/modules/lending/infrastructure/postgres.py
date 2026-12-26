from collections.abc import Callable

import asyncpg

from library.shared.postgres import Statements, transact

from ..application.issue import (
    Attempt,
    Loans,
    Outcome,
    Receipt,
    Request,
    Unconfirmed,
    UnitOfWork,
    Work,
)
from ..domain.issuance import Facts


class Repository:
    def __init__(self, sql: Statements) -> None:
        self.sql = sql

    async def claim(self, request: Request) -> bool:
        result = await self.sql.execute(
            """INSERT INTO lending.attempts (reader, operation, request_key, copy_id)
               VALUES ($1, 'issue', $2, $3)
               ON CONFLICT (reader, operation, request_key) DO NOTHING""",
            request.reader,
            request.key,
            request.copy_id,
        )
        return result == "INSERT 0 1"

    async def previous(self, request: Request) -> Attempt | None:
        row = await self.sql.row(
            """SELECT reader, operation, request_key, copy_id, loan_id, issued_at
               FROM lending.attempts
               WHERE reader=$1 AND operation='issue' AND request_key=$2 FOR UPDATE""",
            request.reader,
            request.key,
        )
        if row is None or row["loan_id"] is None:
            return None
        return Attempt(
            row["reader"],
            row["operation"],
            row["request_key"],
            row["copy_id"],
            Receipt(row["loan_id"], row["reader"], row["copy_id"], row["issued_at"]),
        )

    async def protect(self, request: Request) -> Facts:
        permission = await self.sql.row(
            "SELECT eligible FROM lending.permissions WHERE reader=$1 FOR SHARE", request.reader
        )
        copy = await self.sql.row(
            "SELECT copy_id FROM lending.copies WHERE copy_id=$1 FOR UPDATE", request.copy_id
        )
        # READ COMMITTED takes a fresh snapshot after the copy lock wait.
        active = await self.sql.row(
            "SELECT loan_id FROM lending.loans WHERE copy_id=$1 AND returned_at IS NULL",
            request.copy_id,
        )
        return Facts(
            permission is not None and permission["eligible"], copy is not None, active is not None
        )

    async def issue(self, request: Request) -> Receipt:
        row = await self.sql.row(
            """INSERT INTO lending.loans (reader, copy_id) VALUES ($1, $2)
               RETURNING loan_id, reader, copy_id, issued_at""",
            request.reader,
            request.copy_id,
        )
        if row is None:
            raise RuntimeError("loan was not stored")
        return Receipt(row["loan_id"], row["reader"], row["copy_id"], row["issued_at"])

    async def complete(self, request: Request, receipt: Receipt) -> None:
        result = await self.sql.execute(
            """UPDATE lending.attempts SET loan_id=$3, issued_at=$4
               WHERE reader=$1 AND operation='issue' AND request_key=$2 AND loan_id IS NULL""",
            request.reader,
            request.key,
            receipt.loan_id,
            receipt.issued_at,
        )
        if result != "UPDATE 1":
            raise RuntimeError("attempt was not completed")

    async def record_event(self, request: Request, receipt: Receipt) -> None:
        result = await self.sql.execute(
            """INSERT INTO lending.outbox
               (reader, operation, request_key, loan_id, copy_id, issued_at, kind)
               VALUES ($1, 'issue', $2, $3, $4, $5, 'LoanIssued')""",
            request.reader,
            request.key,
            receipt.loan_id,
            receipt.copy_id,
            receipt.issued_at,
        )
        if result != "INSERT 0 1":
            raise RuntimeError("event was not recorded")


def unit_of_work(pool: asyncpg.Pool) -> UnitOfWork:
    def bind(sql: Statements) -> Loans:
        return Repository(sql)

    async def run(work: Work, commit: Callable[[Outcome], bool]) -> Outcome:
        return await transact(pool, bind, work, commit, Unconfirmed)

    return run
