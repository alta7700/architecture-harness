# Model synchronization

The maintainer accepted `799251c5b7f73e32ac074bc576017821bc75a03b`. Commit `0d62619` records the [acceptance decision](acceptance.md). Model revision `54939f7f5a16fdfd19877a513396a38b69865757` describes how UOW-01 follows each attempt to its saved order, checks database-generated values and preserves the original receipt on retry. [Harness model](https://github.com/alta7700/architecture-harness/blob/54939f7f5a16fdfd19877a513396a38b69865757/docs/architecture/README.md#postgresql-schema-transitions)

The canonical PostgreSQL specification includes the accepted requirement and all eight scenarios. OpenSpec 2.2.0 validated all ten canonical specifications in strict mode. [Canonical requirement](https://github.com/alta7700/architecture-harness/blob/54939f7f5a16fdfd19877a513396a38b69865757/openspec/specs/postgres-schema-transitions/spec.md#requirement-bind-a-generated-receipt-to-its-persisted-attempt)
