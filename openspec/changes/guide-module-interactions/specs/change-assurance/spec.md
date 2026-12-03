## ADDED Requirements

### Requirement: Recommend an interaction across business owners
For a feature crossing business owners, the designing agent SHALL recommend an interaction, identify each transaction owner and explain recovery from partial success using the business requirements.

#### Scenario: An immediate decision is needed
- **WHEN** checkout needs a stock decision before it can create an order and holding stock briefly is acceptable
- **THEN** the brief recommends awaiting the injected Warehouse operation, states when each owner commits, and explains how to release the specific reservation if order creation definitively fails.

#### Scenario: Recovery precedes the first reserve commit
- **WHEN** a checkout restarts, the first reserve request can still arrive, and Warehouse has no recorded outcome for its attempt ID yet
- **THEN** the proposal keeps checkout pending and recovers the stock decision under that same identity. A delayed or repeated request converges on one decision. On completion, an active reservation belongs to its order and a definitively failed checkout holds no stock.

#### Scenario: The caller loses the order commit acknowledgement
- **WHEN** Warehouse confirmed a reservation and the order commit response is lost
- **THEN** the proposed recovery resolves the original attempt at Orders. A committed order keeps its reservation. An unresolved attempt keeps its hold pending resolution. A definitive failure releases only its reservation and retries an interrupted release safely.

#### Scenario: A payment can precede its downstream order update
- **WHEN** Payments can confirm capture while Orders still shows the previous state
- **THEN** the brief explains the tolerated delay, the atomic payment and outbox write, reliable relay, and how Orders processes redelivery without applying the effect twice.

#### Scenario: One final commit decision is indispensable
- **WHEN** independent outcomes would violate a business invariant and compensation is unacceptable
- **THEN** the brief considers two-phase commit only with prepare support from every participant and a recoverable coordinator decision. If those conditions cannot be met, it states the conflict and seeks a change in the boundary or promise.

#### Scenario: Both writes belong to one owner
- **WHEN** Storage moves a copy between two shelves it owns
- **THEN** the existing local Unit of Work suffices. The cross-owner decision prompt does not add a coordination step to that feature.
