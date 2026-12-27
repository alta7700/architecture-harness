# Verification of Harness 0.3.4

| Artifact | Revision |
| --- | --- |
| Independently reviewed design | `289080c3114c803d481d1573ae8b231f14889658` |
| Package producer | `ea0ca06dd31a0c29de62f169255506ad7ffdf8e6` |
| Kit with both SHA-256 pins | `537df55df68010333f7a30df9ce5b86171918c8b` |

## Consumer report

The original 0.3.3 PostgreSQL 18.7 run reproduced the reported diagnostic and the redundant-FK control byte for byte. Against the identical schema and migration, the 0.3.4 run resolved all seven projections and confirmed that the allocating INSERT returned the generated number and time. It used the original binding and SQL with the installed package in a disposable database. The test harness changed its package pin and success assertions and omitted the control DDL. Apart from the kit, producer and source inspection result, every field in the two reports matched. The observed scenario covers the consumer's qualification SQL. The consumer reviews the application implementation and adopts its release separately.

## Independent review

The implementation reviewer compared the package producer with the design, checked both installed archive hashes and ran the four new PostgreSQL tests covering thirteen catalogs. An additional three-column FK mapped the middle column to the order. The database refused an absent order with SQLSTATE 23503. After allowing a null third column under MATCH SIMPLE, the database accepted an unmatched reference and Harness reported insufficient provenance. Replaying a historical 0.3.3 report through the installed 0.3.4 worker succeeded with all 36 observations. The previous single-column trial and its 677 SQL bytes matched across the base, producer and kit. The reviewer recommended acceptance.

The independent project's React `submit` warning was present in both its base and candidate at complexity 13 with a warning threshold of 10. The reviewer verified identical web source trees and budget settings and closed the ordinary warning for this change.

## Repeatable checks

- Node 24.18.0, `npm test`: all 67 driver tests passed.
- PostgreSQL 18.7, `node --test` on `composite-receipts.test.mjs`, `persisted-receipts.test.mjs` and `receipt.test.mjs` under `profiles/greenfield/test/transactions-review` with `HARNESS_GREENFIELD_TOOLS` pointing into the clean install: 19 passed. The new cases cover column order, qualification by schema, independent uniqueness, both null modes, NOT VALID, NOT ENFORCED and disabled or replica-only triggers.
- `install-composite-receipts` and `install-project` in two fresh directories produced identical runner and toolchain identities and checked both published archive SHA-256 values.
- OpenSpec 2.2.0, `openspec validate --all --strict`: 13 passed before archive.

## Local and hosted composite trial

The fresh project's candidate `ef7581b3b70dfd92ee15020bd28e14de2736496a` passed against base `c7152c5ac4d2f5f931db8f1b5adfcdc004aa1791`. Its candidate check returned 0, the transaction worker supplied 36 observations and all 13 Nx tasks passed. Both allocation orders and retries returned the corresponding saved receipts. Separate real candidate revisions with a wrong timestamp and an incorrect amount returned 1. Moving the allocating statement away from its approved site returned 2. The join rejected all twelve altered reports.

The hosted composite job and the historical single-column job passed. The downloaded composite `receipt-controls.json`, `receipt-plan.json` and `candidate-join.json` matched the local files byte for byte. The general architecture workflow passed the package, accepted-base and clean checks. Its two deliberate violation and missing-evidence controls returned their expected failing statuses. [Composite PostgreSQL job](https://github.com/alta7700/architecture-harness/actions/runs/49041907659/job/150850071813) · [Single-column PostgreSQL job](https://github.com/alta7700/architecture-harness/actions/runs/49041907659/job/150850071827) · [Architecture matrix](https://github.com/alta7700/architecture-harness/actions/runs/49041907531)
