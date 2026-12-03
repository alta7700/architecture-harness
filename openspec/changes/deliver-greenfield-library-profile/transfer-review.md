# Shelf transfer implementation review

The project maintainer approved the transfer design at standalone `07bb04dc89c79ead89bcc2c87236d5dd4bb62c57`, the library profile at `c34633e64297e15098756adfcca6b8c1a48ff4e2` and the feature-specific verification bindings at `0bcce8c49ba41b9c272b659f0fe24c609104bd60`. The real baseline adoption is `d8b576c4f89610c43f9797ca6152305c1c8fa9b7`. The scoped decision at `5ca9d219e522cbc4b6c8a512d53862a7374cefec` is the verification base. Feature implementation `72a246a44f429bc33df82f4626f8fcf923d23d02` is available on the `move-implementation` bundle ref. Its tree is `82b7597e0daa3da9803646222972b88fc2efc123`.

The Storage command checks the expected source against the locked copy, locks both shelves in C collation order, counts occupants in a fresh READ COMMITTED statement and updates one shelf ID. A full destination or stale command preserves every placement. Five public routes share the server and offline OpenAPI registry. After an uncertain response the desk reads both shelves, retains its pending state on failed or conflicting observations and allows the librarian to locate the exact copy on a third shelf. A new move requires deliberate confirmation.

## Reproduction and observed results

From Harness, verify the bundle checksum and clone the named implementation ref. Follow the [library instructions](../../../examples/library/README.md) to start the application or run its seven suites against a disposable migrated PostgreSQL database. The test count is 70. All passed from a clean local clone. The [hosted library job](https://github.com/alta7700/architecture-harness/actions/runs/47205477902) checks the build, generated contracts, formatting, lint, PostgreSQL and Chromium.

The [hosted checker run](https://github.com/alta7700/architecture-harness/actions/runs/47205477913) installed the two accepted archives and compared the real base and implementation. All five [hosted reports](https://github.com/alta7700/architecture-harness/actions/runs/47205477913/artifacts/15774875795) matched the local reports after the accepted runner's OS and database normalization. The artifact SHA-256 is `7256d6c84339300c44b42e500ff307854c7c080922551cbd392ef60e7ff94a4f`.

| Control | Exit | Observation |
| --- | --- | --- |
| Apply on the scoped decision | 0 | All 22 selectors across the five version 1 obligations resolve. |
| Ordinary feature check | 0 | Nine required check results. Storage owns the writes. Intake and move both completed success, forced rollback and retained-repository probes. The five-operation contract and actual React caller agreed. |
| Acceptance before an independent verdict exists | 2 | The implementation alone cannot satisfy acceptance readiness. |
| Remove the move conflict response | 1 | The public contract checker reports the missing 409 guarantee. |
| Widen its error code enum | 1 | The checker reports the changed 409 guarantee and the client fails against freshly generated types. |

The PostgreSQL contention tests observed distinct backend PIDs and an explicit waiting shelf lock before capacity checks. They exercised both mixed winners, two moves, two writers on one copy and opposite-direction moves. Bypassing intake's lock failed both mixed controls. Another disposable variant lost the source copy on a full-shelf refusal. Its imports still passed and the public placement oracle failed.

The independent reviewer reproduced a stale card during rapid A–B–A navigation on the first implementation. On the submitted revision, holding both reads leaves zero move actions and zero POSTs. A fresh response containing a different inventory ID exposes only the newly observed copy. Two synchronous submissions produced a single request. The final browser complexity warning is 13 against 10 in the move form, down from a baseline maximum of 15. The reviewer retained the warning with its reason and a condition for revisiting it. The backend maximum is 5, and each owner imports two foreign contexts.

The independent reviewer recorded a favorable [conformance verdict](../../../examples/library/architecture/decisions/move-copy-between-shelves/verdict.json) at standalone commit `a0672a832c0e36b805238264a5e22fe8070ea84d`. Its [mechanical evidence](../../../examples/library/architecture/decisions/move-copy-between-shelves/evidence.json) was recorded at `55c725890172d770c48ed9a04dd72db9b2dba489` with canonical SHA-256 `6742064fa583bd40aaeb274bc68bfa5611ff5ff5b7823ae32037ee97bbe6810e`. Use the real decision `5ca9d219e522cbc4b6c8a512d53862a7374cefec` as base and the verdict commit as head for `gate accept-readiness`. The installed gate returned 0 and resolved all three receipts. The project model and native archive follow the maintainer's feature acceptance.
