# 0007 · Qualify the opt-in Python lending profile

Accepted on 2026-12-27 by the maintainer's delegated representative. [Decision](../../openspec/changes/archive/2026-12-27-add-python-library-profile/acceptance.md) at `1dada6a3b7878737b1b54414ba6f96bcf338a421` · [Independent review](../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/07-stage.md)

## Decision

Keep the installed Node driver and add the Python checks through a separately selected profile. The [synthetic library](../../examples/python-library-history/README.md) exercises one FastAPI service, direct asyncpg and two Dbmate migrations. Its first loan starts from an empty repository. The borrower return exercises a second feature through a separately reviewed project change. Each project must supply its own intent, policies and acceptance history.

## Why

An HTTP contract alone cannot establish which handler runs, who may update a table or whether a command rolled back. The [profile](../../openspec/specs/greenfield-python-profile/spec.md) keeps the domain decision independently testable. The checker derives registrations, possible SQL effects and execution evidence separately. A second connection observes the stored outcome. Server records and controlled contention establish participation and rollback where the final rows alone would be ambiguous.

Requiring a maintainer to copy SQL and source locations into a change would make the project maintain two inventories. The [return audit](../../examples/python-library-history/return-audit.md) shows which business decisions remain explicit and which facts can be recovered after implementation. A new observation cannot expand a grant. Unsupported paths leave a visible gap.

## Consequences

The [qualification record](../../profiles/python/evidence/qualification.md) covers one provisioned macOS arm64 host and local Git receive. The historical Node 0.4.2 path remains usable without selecting Python. The two Node runs retained the same complexity warning and the same installed policy. No threshold or exception changed.

Use the [approved selectors](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-transition.md) only on their authorized project revisions. Check the [archived example](../../examples/python-library-history/return-archive.md) separately. The old issue and list APIs require lossless handling of large numeric IDs before constructing a return. The outbox guarantee ends at persistence.

Review new execution environments, driver stacks, operations outside the qualified cases or broader distribution independently. This decision covers no hosted runner, production deployment, other consumer, general behavior comparator or release.
