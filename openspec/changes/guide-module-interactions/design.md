# Design

## Context

The accepted [TypeScript design](../archive/2026-12-01-implement-core-check-loop/design.md#constructing-and-testing-a-consumer) illustrates an injected stock operation and a payment outbox. The import graph establishes which code a module loads. It cannot tell the maintainer what checkout promises when stock has been reserved and a connection drops. The existing [approval workflow](../../specs/change-assurance/spec.md) already binds the decision to a feature revision.

## Goals / Non-Goals

Give the designer a short decision procedure and the reviewer a way to challenge its business outcome. Deliver a guide and a replayable example using synthetic owners. Production Orders, Warehouse, Payments, a broker and a distributed transaction manager are outside this change.

## Decisions

### What the agent brings to the brief

Use the Harness project's OpenSpec `rules.design` to point to a guide under `docs/architecture/`. The guide applies when a scenario relies on another owner's public operation or event. For each such scenario, identify who owns the decision and data, when the caller needs an answer, which intermediate state users can observe and tolerate, and whether an earlier effect can be reversed at acceptable business cost. Name the recommended interaction, each commit, the recovery owner, an observable acceptance case and the strongest viable alternative with its trade-off. Ask the maintainer about a missing business fact when it changes the choice. A read-only dependency can need a timely answer without creating an effect to compensate.

| Business condition | Recommendation | What the reviewer should challenge |
| --- | --- | --- |
| A caller needs an answer now. Independently committed effects can be reconciled. | Invoke the public operation through a dependency supplied by the consumer's bootstrap. Each owner commits its own writes. Add compensation where the first effect must be undone. | Which result permits the next step? What happens on timeout, crash or failed compensation? |
| The caller can finish while another owner still shows the previous state. Eventual delivery matters. | Commit the business fact and an outbox record together. Relay it with retries. The consumer atomically records event identity and effect in its own transaction. | Which state can lag? Is redelivery safe after the consumer commits but its acknowledgement is lost? |
| All participants must reach one final commit decision. Compensating a completed effect is unacceptable. | Consider two-phase commit (2PC) if every participant supports durable prepare and a coordinator can recover and finish the recorded decision. | Can the business tolerate prepared participants waiting with locks held? Who recovers a participant that missed the decision? |

If a participant cannot prepare, bring the conflict to the maintainer. One alternative is to place the invariant under one owner if the business boundary permits it. Another is to renegotiate the visible intermediate state. A local call, shared PostgreSQL server or synchronous wait alone supplies no common commit decision. Storage moving a copy between its own shelves stays a single-owner operation. [PostgreSQL two-phase transactions](https://www.postgresql.org/docs/18/two-phase.html) · [Prepared transactions and retained locks](https://www.postgresql.org/docs/18/sql-prepare-transaction.html)

### Checkout recovery

Suppose checkout can wait for Warehouse, and the business accepts a temporary reservation until Orders finishes. Before dispatch, Orders durably records an attempt ID, immutable cart and pending reservation request. Warehouse makes the stock decision under that identity. It atomically records either a refusal or a reservation and its ID, handles concurrent requests for the same cart idempotently, and rejects reuse for different items.

While the reserve outcome is unknown, Orders keeps that phase open. An empty lookup may precede the first request arriving. Recovery reissues the same request by attempt ID until Warehouse supplies its authoritative result. Warehouse refusal ends checkout. Confirmation lets Orders persist the reservation ID and advance to order creation. A process that restarts between confirmation and this write repeats the same lookup or command. An unavailable Warehouse can prolong checkout and requires operational attention. The example promises no time-based cancellation.

Before attempting the order write, Orders records that order creation has started and retains the reservation ID. The writer locks the attempt, verifies that it can still create the order, then commits the order and successful attempt together. If the order transaction rolls back, the earlier attempt record survives. Recovery serializes with the writer on the same row. If success was committed, it preserves the order and hold. Once the lock is acquired and the authoritative state still shows an unfinished order transaction with no order, recovery can fence all future writers by atomically recording terminal failure and pending release. A writer arriving later must observe this terminal state. Thus even a crash after rollback and before recording failure leaves a recovery path. Only this definitive, durable failure permits release. A timeout, an unavailable primary or an empty read while a writer can still commit leaves the outcome unresolved.

| Interruption | Recovery action | End state to observe |
| --- | --- | --- |
| A restart and empty Warehouse lookup precede the first reserve commit | Keep the request pending. Issue the same reserve by attempt ID while the delayed first request can still arrive. | The two calls converge on one Warehouse decision. After recovery either one order owns the active reservation, or terminal failure leaves no active hold. |
| Process dies after Warehouse commits but before Orders records the reply | Recover the original reservation by attempt ID. Resume the same checkout. | At most one reservation and one order for the attempt. |
| Order creation definitively rolls back | Record terminal failure and pending release durably in Orders. Call the injected `Warehouse.release(reservationId)` in a fresh Warehouse transaction. | No order for this attempt. That reservation is released. Other reservations are intact. |
| The order commits and its acknowledgement is lost | Read the authoritative attempt under the same serialization rule. A committed attempt identifies its order and reservation. | Exactly one order references the original, still-active reservation. No release is sent. |
| Recovery cannot establish the decision | Keep the attempt recoverable and retain stock. Retry authoritative resolution when available. | Pending while uncertain. No release or duplicate order. |
| Release fails, its reply is lost, or Orders crashes before marking it complete | Retry the same pending release. Warehouse records the terminal state by reservation ID. An old reserve replay for the same attempt cannot reactivate it. | The specific stock is freed once. The durable recovery work finishes after confirmation. |

### Other business requirements

For `PaymentCaptured`, payment confirmation is authoritative before Orders processes it. Payments commits the payment and outbox row together. After a crash a relay can deliver it again. Orders commits its deduplication record and update together. Confirming payment therefore need not wait for Orders. This choice depends on the business tolerating that gap.

For a 2PC candidate, name the actual resource managers, durable global transaction identity, prepare support, coordinator decision log, and owner of recovery. The coordinator can make a commit decision only after every participant prepared. It records the decision durably before directing participants to finish, and re-drives that decision after restart. A prepared participant with an unknown decision waits for authoritative resolution. If this wait is unacceptable, propose a different business boundary or surface the conflict. A common final decision does not promise simultaneous visibility of all participants to independent reads.

### Evidence for approval

| Version 1 obligation | Selected design and specification | Acceptance evidence after implementation |
| --- | --- | --- |
| Interaction recommendation | What the agent brings to the brief and all scenarios of the [delta](specs/change-assurance/spec.md) | Generate design instructions for a disposable change. A reviewer uses the resulting prompt to assess an immediate checkout, a delayed update and the single-owner shelf move. |
| Recover checkout safely | Checkout recovery plus the immediate-decision, delayed-first-reserve and lost-acknowledgement scenarios | A small executable worked example restarts the recovering actor from retained owner state. Delay the first reserve until after a restart and an empty lookup. Assert the order, reservation ID/state, release calls and an unrelated reservation for confirmed rollback, committed-but-unacknowledged, unresolved and retried compensation paths. An eager release on lost acknowledgement must fail the committed-order assertion. |
| Justify events and 2PC | Other business requirements plus the payment and single-decision scenarios | Review the payment redelivery trace, a recoverable all-prepared decision, and a participant lacking prepare. Explain the business trade-off in each example. |

## Risks / Trade-offs

A recovery example can hide the hardest failure by handing the worker an in-memory success flag. Restart from owner records and inject lost replies after the corresponding commit. Use a pending attempt with an active writer to expose a mistaken conclusion from an empty read. Example tests establish the illustrated outcomes. Actual projects bind their own storage, invocation and failure tests during feature design.

## Migration Plan

Add the guide, design prompt and example after approval. Verify discovery via normal OpenSpec instructions and independently review the examples. Accepted project decisions retain their original scope. Future cross-owner features use the guide when preparing their own design.
