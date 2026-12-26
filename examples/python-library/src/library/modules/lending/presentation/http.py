from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from ..application.issue import Handler, Receipt, Request, Unconfirmed
from ..domain.issuance import Refusal


class Body(BaseModel):
    copy_id: str = Field(min_length=1, max_length=100)


# Public test credentials. Identity never comes from the request body.
READERS = {"Bearer sample-a": "ada", "Bearer sample-b": "ben", "Bearer sample-c": "cy"}
STATUS = {
    Refusal.INELIGIBLE: 403,
    Refusal.MISSING: 404,
    Refusal.UNAVAILABLE: 409,
    Refusal.KEY_CONFLICT: 409,
}


async def authenticate(authorization: Annotated[str | None, Header()] = None) -> str:
    actor = READERS.get(authorization or "")
    if actor is None:
        raise HTTPException(401, "unauthenticated")
    return actor


def routes(handle: Handler) -> APIRouter:
    router = APIRouter()

    @router.post("/loans", status_code=201)
    async def issue(
        body: Body,
        idempotency_key: Annotated[str, Header(min_length=1, max_length=100)],
        actor: Annotated[str, Depends(authenticate)],
    ) -> Receipt:
        try:
            result = await handle(Request(actor, idempotency_key, body.copy_id))
        except Unconfirmed as error:
            raise HTTPException(503, "unconfirmed") from error
        if isinstance(result, Refusal):
            raise HTTPException(STATUS[result], result.value)
        return result

    return router
