# Move design

## Context

The [accepted model](../../../architecture/model.json) covers four public operations at library revision `a617fd9b920a1b71bd33f2aeed3773142e9bf390`. Storage owns one row per physical copy with a non-null shelf reference. Intake already locks the destination shelf, counts its copies in a subsequent statement and uses the pure shelf capacity rule. The current desk renders a card per inventory ID. Its intake-recovery state is keyed by destination.

## Goals / Non-Goals

Preserve identity, capacity and the librarian's intent across concurrent operations. This is a local Storage command. The existing schema can express it by changing one foreign key. Loan records, return flows, a copy-locator endpoint, distributed coordination and schema changes fall outside this feature.

## Decisions

### Ownership and transaction

The Storage HTTP adapter maps the public request into a move command. The existing deployment and access model applies. The Storage application owns a narrow transaction-scoped repository port for locking a copy, locking shelves, reading occupancy and updating that copy's shelf. Bind the port through the existing shared Unit of Work factory. Reuse Storage's capacity decision and shelf access logic with intake. Catalog has no role in the move. Storage updates only `storage.copies.shelf_id` on the selected row. Delete-and-reinsert would undermine copy identity. A separate Transfers owner would split the capacity decision from the data it protects.

### Public operation

Add `POST /v1/copies/{copyId}/move` with strict JSON body `{"expectedSourceShelfId":"A-01","destinationShelfId":"B-02"}`. The client takes the expected source from the observed shelf card. [Contract definitions](contract.json) bind request fields, response shapes and closed error-code sets; the outcome table binds their meaning. Register the operation in Storage's existing Hono/Zod presentation, generate OpenAPI offline and regenerate the React caller types. The existing four operations remain compatible.

| Evaluate in this order | Public outcome |
| --- | --- |
| Missing/malformed JSON, extra keys, invalid identifiers or equal requested shelf IDs | 400 `INVALID_REQUEST`. No database write. |
| No row matches the supplied copy ID | 404 `COPY_UNKNOWN`. Treat identifiers as public strings. Resolve only the exact representation emitted by intake, including IDs above 99,999. A syntactically valid but noncanonical or out-of-range lookup yields 404 without a database cast error. |
| Locked placement differs from expected source | 409 `COPY_MOVED`. This includes a repeat after success, a source ID that never existed and a copy already on the destination. A stale command cannot repoint the copy, even if the requested destination is unknown or full. |
| Expected source matches and the destination does not exist | 404 `SHELF_UNKNOWN`. |
| Expected source matches and the destination is full | 409 `SHELF_FULL`. No placement is changed by the command. |
| One placement row updated and commit acknowledged | 200 `{"copyId":"CP-00001","shelfId":"B-02"}`. The returned IDs identify the actual copy and resulting shelf. |
| Technical failure or uncertain commit | 500 `SERVICE_UNAVAILABLE` when a response can be sent. A lost connection can yield no HTTP response. Both require reconciliation. |

The maintainer selected the expected-source precondition over executing an old command from the copy's latest position. It compares current position only. A copy that has travelled away and back to the expected shelf satisfies it. A history revision or a durable idempotency key would provide stronger semantics and require new persistent state.

### Locking and capacity

1. Inside the Storage Unit of Work at READ COMMITTED, lock the single copy row by its immutable ID. Read its current book and shelf from the locked row. Return the unknown or stale outcome before locking shelves.
2. Lock the source and destination shelf rows for update in **one stable order** by immutable shelf ID using PostgreSQL's C collation for every move. Acquire neither shelf in caller-supplied order. Intake keeps taking its one destination lock before checking capacity and inserts only a new copy.
3. After the shelf locks have been granted, issue a **separate statement** to count destination copies. Its READ COMMITTED snapshot includes placements committed by the previous lock holder. A count embedded in the waiting lock statement could see the earlier snapshot. Apply the shelf rule to that count. On success update precisely the locked copy's shelf and require exactly one affected row. The Unit of Work commits acceptance, rolls back a refusal or exception and reports an uncertain acknowledgement as unconfirmed. [PostgreSQL statement snapshots](https://www.postgresql.org/docs/18/transaction-iso.html#XACT-READ-COMMITTED) · [Row locks and deadlock prevention](https://www.postgresql.org/docs/18/explicit-locking.html#LOCKING-DEADLOCKS)

### Desk and recovery

Provide a move action on the physical copy card. Show its inventory number, source and a choice of other shelves. The server decides capacity even if the directory or screen is stale. Disable duplicate submission for this copy in the tab. Persist the pending copy, expected source and destination in tab storage before dispatch; if persistence fails, keep the command unsent. Intake retains its own recovery behavior.

Acknowledge success only on 200, explain the two 409 causes separately, and refresh the affected shelves. After an ambiguous outcome or reload, read the expected source and destination through the existing public shelf queries. Only reads started after the pending attempt became unconfirmed may settle its UI state. A read failure, or finding the copy on both or neither shelf, keeps the notice and offers a refresh without resending the move. If a third librarian moved it elsewhere, allow the operator to navigate and locate the exact copy through a fresh shelf view, then deliberately start a new move from that observed shelf. A successful read establishes current placement. Attribution to an earlier request remains unknown. No single snapshot across multiple HTTP reads is promised.

### Evidence for approval

Use disposable records with two copies of one title and an unrelated copy. Compare sorted (copy ID, book ID, shelf ID) placements before and after each success or refusal, using fresh connections and the real HTTP queries. Exercise the closed contract, precedence table, same-copy races, and opposite-direction moves between two shelves with room. Inject a failure after the update before commit and a lost acknowledgement after a real commit. Check rollback or the actual committed placement from a separate session. Chromium covers success, full, stale and reload during an unconfirmed POST, counts requests and checks the rendered copy ID.

For last-slot move/move and move/intake, deliberately hold the first writer at the destination shelf lock. Start the second on another backend. Record distinct backend PIDs, the holder blocking the waiter, and the waiter's **explicit capacity-lock statement on the destination before any occupancy count or placement write**. The test must distinguish this from a later wait caused by foreign-key enforcement. Bound the wait and release barriers on failure. Exercise each mixed winner. On completion verify both statuses and the complete affected placements. In a disposable variant bypass intake's explicit serialization and require this oracle to fail. In a separate variant lose the source placement on the full-shelf path; the import graph must stay clean and the public refusal oracle must fail.

### Lifecycle and selectors

The [obligations](obligations.json) are version 1 at the immutable standalone design commit. Each entry selects spec requirements, design sections, contract pointers and the transitive definitions they use. The independent reviewer records the exact design revision. The maintainer's later decision must name this revision and reviewed obligation versions. Before Apply, establish independent review and maintainer adoption of the greenfield runner and binding as required by the outer change, record the real decision in the library Git history and check ancestry and absence of transfer implementation through that decision. Native OpenSpec readiness alone leaves the gate incomplete. A material change of ownership, behavior, selected schema or coverage reopens review and maintainer approval. An independent reviewer can justify purely editorial equivalence.

## Risks / Trade-offs

The two shelf locks serialize concurrent changes involving the same shelves. They make the capacity invariant and the lock order shared with intake straightforward to test. The losing command may require another operator action. Automatically retrying after an uncertain commit could override a colleague's newer work.

## Migration plan

Register the additive route and deploy the backend before enabling the updated desk. Existing copy rows and IDs already have the required placement. Roll back the desk before removing the route, and retain every committed placement. Update the baseline's four-route and absent-move assertions to verify the additive fifth route and preserve the original operations' full contracts.
