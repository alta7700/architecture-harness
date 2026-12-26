import asyncpg
from fastapi import APIRouter

from .application.issue import Handler, UnitOfWork, issue_handler
from .infrastructure.postgres import unit_of_work
from .presentation.http import routes


def lending(run: UnitOfWork) -> Handler:
    return issue_handler(run)


def http_api(pool: asyncpg.Pool) -> APIRouter:
    return routes(lending(unit_of_work(pool)))
