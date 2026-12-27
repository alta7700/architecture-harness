# Model synchronization

The maintainer accepted `b3f2a397117fcd6844a18d917c4f78173128468f`. Commit `8635791` records that decision. Model revision `a6c47c7f9baa454340ce336e699b0b6e5ffb5099` records the reader and writer roles, the ordered claim and lookup, and the distinct initial and replay results. [Acceptance](acceptance.md) · [Updated Harness model](https://github.com/alta7700/architecture-harness/blob/a6c47c7f9baa454340ce336e699b0b6e5ffb5099/docs/architecture/README.md#postgresql-schema-transitions)

The canonical PostgreSQL specification contains the approved requirement with all eight scenarios. Six scenarios extend the two existing cases. OpenSpec 2.2.0 validated all ten canonical specifications in strict mode. [Canonical requirement](https://github.com/alta7700/architecture-harness/blob/a6c47c7f9baa454340ce336e699b0b6e5ffb5099/openspec/specs/postgres-schema-transitions/spec.md#requirement-prove-each-participant-and-mutable-precondition)
