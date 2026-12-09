# Choosing an interaction between modules

Start with the promise the caller makes. For each scenario crossing business owners, write down who can change each fact, when the caller owes an answer, which intermediate state the business can live with and what it would cost to undo the first effect. Recommend one interaction. Name each transaction owner, the observable result after a partial failure, who recovers it, and one viable alternative. Bring a missing business fact to the maintainer when it changes the recommendation.

Moving a copy between two shelves changes one fact owned by Storage. Its local Unit of Work covers both shelves. Reading a title from Catalog may require an immediate reply, but that read creates no effect to reverse. Apply the questions to the specific operation.

## Checkout needs a stock decision now

Orders needs the stock answer before promising an order. The business permits a temporary hold and can free it if checkout fails. Inject Warehouse's public reserve operation into Orders at bootstrap. Warehouse commits the reservation in its own transaction before it answers. Orders commits the order in a second transaction. An asynchronous request would require a pending checkout visible to the caller, which changes the promise.

1. Orders durably records an attempt ID and immutable cart before sending anything. Warehouse decides once per attempt, stores either a refusal or a reservation ID, and rejects reuse for another cart. If the reply is lost, recover or repeat the same request. Even an empty lookup can precede the arrival of the first request.
2. With a confirmed reservation, Orders persists the ID and the start of order creation. Its order writer serializes on the attempt. It can write the order only while creation is authorized, and commits the order and successful status together.
3. If the order writer rolls back, the start record survives. Recovery obtains the same lock, reads the authoritative result, and can fence late writers by recording terminal failure and pending release together. It calls the public release operation only after that decision commits. Warehouse frees precisely that reservation in a fresh transaction. If a release or its reply is lost, Orders retries the durable pending work. A delayed duplicate reserve cannot revive a released reservation.
4. If the order commit reply is lost, the caller reports an unresolved outcome until Orders can read under that lock. An existing order keeps its reservation. An unavailable writer or a busy lock leaves recovery pending. A missing order in a stale or unlocked read provides insufficient evidence for release.

Run the worked example from the Harness root with Python 3.11 or later and its standard SQLite module. The replay creates separate temporary databases for Orders and Warehouse. Each restarted worker opens fresh connections. The example uses SQLite's writer lock to serialize the decision. A service can use a row lock or an equivalent conditional update on the attempt.

```sh
python3 -B docs/architecture/examples/checkout/test_recovery.py -v
```

The assertions read both owners after the failure. A successful order points to an active reservation. A failed checkout leaves its reservation released and another customer's hold active. The adverse control injects an eager release after a lost order acknowledgement and expects the committed-order assertion to catch it.

## A payment can precede its downstream order update

Payments can confirm a captured payment while Orders still shows the previous state. Commit the payment and a uniquely identified `PaymentCaptured` outbox row together. A relay retries pending delivery. Orders commits the event identity and the order update together in its own transaction. If it commits and the acknowledgement is lost, redelivery sees the identity and completes without applying the effect twice. If Orders was unavailable, the payment stays confirmed and the update is pending. The relay owns redelivery and Orders owns processing. Monitor outstanding delivery against the delay the business accepts.

A synchronous update would tie payment confirmation to Orders' availability and still leave a recovery problem if the downstream reply were lost. Choose that timing only if the caller actually requires the order decision before a response.

## When compensation cannot fulfill the promise

Consider two-phase commit (2PC) when the participants must reach one final commit outcome, compensation is unacceptable, and **every** participant can durably prepare and recover. Identify the participating resources, their common transaction identity and the owner of the durable coordinator decision. Suppose both participants prepare. The coordinator records commit before notifying them. If it crashes after notifying one, its successor reads that same decision and finishes the other. A prepared participant that cannot learn the decision waits. The retained locks and possible delay are part of the business trade-off. Independent readers can still observe participants finishing at different times. [PostgreSQL two-phase transactions](https://www.postgresql.org/docs/18/two-phase.html)

If one participant is a payment provider with no prepare operation, the design cannot promise 2PC across that boundary. Consider putting the whole invariant under one owner where the business permits it, or ask which intermediate state or compensating action would be acceptable. Neither a shared database server nor a synchronous function call establishes the required guarantee.

## An immediate atomic outcome on one PostgreSQL database

When the caller requires a single final outcome and all writers use one PostgreSQL database, the maintainer may approve the participants under UOW-01 revision 3. For example, Registry can confirm an enrollment together with Access issuing its pass. Supply both public operations through composition, bound to the same active transaction. Each owner implements its own SQL and the Registry command decides whether the outcome commits. Infrastructure revokes every scoped operation as the callback settles, before evaluating the completion decision.

Identify the public entry, repository and write sites for each participant, the expected effects of each branch, the required isolation and how each mutable prerequisite stays protected through completion. Exercise the real command from outside the transaction. An observer should find both records after a confirmed commit and neither after a fault between operations. After an unknown commit outcome, resolve the durable attempt before retrying. [Constitution](../constitution/README.md)
