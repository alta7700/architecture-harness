# Continue the synthetic library on dev

Read [the proposed brief](architecture/brief.md) and the [pinned startup guide](https://github.com/alta7700/architecture-harness/blob/1df40a3866d66108b397069d35350339a2fe2495/profiles/greenfield/start/README.md). Use simple delivery with `dev` for development and `prod` as the future release reference. This history is local. No release branch or remote is needed for the brief.

**Stop before code.** At this checkpoint the example needs an independent verdict and then an explicit project owner decision, each in a separate commit. Identify the exact brief commit, obligation IDs and versions, review and rationale. Reopen material changes or uncertain equivalence. Only the owner can authorize policy changes, limits or exceptions. No Harness or other example decision transfers here.

## Proposed stage 1 constraints for review

Use Architecture Harness change `add-python-library-profile` at `deba49d439b592a3b0f430fac6e9869105495e49`, under `openspec/changes/` in a separate Harness checkout. Consult design sections 1–3, the Python and PostgreSQL specification deltas and tasks 1.1–1.8. The brief defines this project's proposed guarantees.

- One Python 3.14 service. An HTTP test client calls FastAPI with Pydantic at the boundary. No frontend or live identity provider. Compose narrow ports explicitly. Use module-owned parameterized SQL with asyncpg and disposable PostgreSQL 18. A repository-only decision can pass HTTP tests while bypassing L2. Require independent review of that negative control.
- Pin tools and dependencies, use a locked uv install, strict mypy on source and tests, Ruff lint and format checks, pytest and pytest-asyncio. Plan transactional Dbmate migrations with `dbmate migrate --strict`. Reserve nullable return time, operation-scoped attempts and a generic outbox. Test rollback and cancellation, expiration of scoped ports and connection cleanup. Reproduce seed, startup, fault trials and cleanup without Harness.
- Lending alone reads and locks permissions and copies and reads and writes its loans, attempts and events for issuance. Catalog owns descriptions. No Catalog call can authorize or block issuance. The stage 5 display query has no write or compensation. Stage 6 adds `POST /loans/{loanId}/return` only through its own change.

## Evidence still missing

The starter's TypeScript workflow cannot qualify Python. There is no application, schema, project setting, adoption or local OpenSpec change here yet. Never fill gaps using example bindings. Commit the runnable service separately. Link real settings and the project change here when available. Readiness remains incomplete until the installed Python profile can verify the service and the owner separately adopts independently reviewed settings in stage 5.
