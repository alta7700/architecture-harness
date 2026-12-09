## Why

A project adding a PostgreSQL table needs its ownership and transaction checks to inspect the schema it will run. With kit `8b2ca49` and the installed 0.2.1 driver, the same committed migration candidate receives OWN-01 exit 0 on the baseline database and exit 2 on the database migrated from that candidate. The existing CI jobs prepare those databases from different Git inputs. A second question arises when one business outcome requires two modules to write through their own public operations in one PostgreSQL transaction. [Neutral experiments](evidence/README.md)

## What Changes

- Verify the migration inputs before running them. Give the architecture job, isolated application job and transaction probes the same approved expected PostgreSQL schema, with independent observations from their databases.
- Support one reviewed, additive transition for one feature on one adopted PostgreSQL store. Keep the existing application usable while future modules, SQL and bindings await activation. Use the existing adoption and exact JSON delta checks as the starting point.
- Propose a versioned amendment to UOW-01 to allow an explicitly approved local transaction with several data owners. Bind each participant to its own public operation, scoped writer and evidence. Keep one authority for the command outcome.
- Carry the transition and observed schema through Nx, report verification, acceptance, archive and subsequent adoption. Qualify the installed kit on a synthetic feature and replay the existing profiles.

## Capabilities

### New Capabilities

- `postgres-schema-transitions` covers source and database identity, activation of reviewed inputs, participant evidence and promotion of an accepted transition.

### Modified Capabilities

- `project-constitution` clarifies UOW-01 for an explicitly bound multi-owner command on one physical PostgreSQL transaction. The exact proposed obligation and its adoption decision are part of design review.

## Impact

The proposal affects policy resolution, the installed PostgreSQL adapters, project setup, both CI jobs, report comparison and the archive gate. The existing distribution at 0.2.1 stays reproducible. Future implementation would release a separately pinned kit. Each project would adopt its own pins, bindings and feature approval. This PR contains a design and diagnostics of the released kit.
