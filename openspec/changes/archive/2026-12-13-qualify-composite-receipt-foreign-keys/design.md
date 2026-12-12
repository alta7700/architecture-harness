# Receipt provenance through an enforced foreign key

## Context

The successful receipt resolves a saved, non-null attempt reference to exactly one order. The order number has its own primary or unique key. A second column in the reference constrains a property such as the channel. The PostgreSQL catalog already contains deparsed constraints, column metadata and internal trigger information and already contributes to the schema digest.

## Decisions

1. Parse each relevant, validated and enforced FK definition using the existing PostgreSQL parser. Compare the qualified target table and the source and target names at the same ordinal within one constraint. Keep the independent checks of the unique attempt key, globally unique order number, their types and generation. Qualify any independently sufficient FK. Other FKs may coexist.
2. Require the FK's internal referential checks and actions to be active for normal application writes on both relations. Treat unavailable or unsupported evidence as incomplete. On ordinary MATCH SIMPLE, require every companion referencing column to have proven, enforced and validated NOT NULL. A non-null order reference with a nullable channel could otherwise be stored without a referenced order. MATCH FULL enforces all-or-none nullness, so a saved non-null order reference suffices. A pending attempt may have a null order number under the applicable PostgreSQL rules.
3. Use the same catalog and checker in live verification and replay. Retain the single-column case, existing hashes and proof format. A second FK would duplicate a database invariant and force a migration solely for tooling. Reliance on an observed JOIN alone could bless rows even in the absence of an enforceable relationship.
4. Build the two 0.3.4 archives from an immutable producer, publish their SHA-256 values, add a pinned install command and support discovery via install-project. Rehearse a synthetic composite-only schema with both allocation orders, retries and the existing forged-evidence controls. Re-run the original source inspection privately against the unchanged consumer migration. The consuming project decides whether to adopt the release.

## Verification and authority

Exercise different positions, misaligned pairs, nullable companions, inactive or unvalidated evidence, a same-named table in a different schema and absence of standalone uniqueness on PostgreSQL 18.7. Preserve the existing single-column control. No consumer identifiers, SQL or business data are needed in public fixtures. The maintainer authorized this particular incoming request through design, implementation, review and delivery in advance. Independent design and implementation reviews remain required.
