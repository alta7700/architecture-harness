# greenfield-python-profile Specification

## Purpose

Let a team start an independently verifiable Python service from an empty Git repository and judge the cost and guarantees of its next feature.

## Requirements

### Requirement: Separate the first working service from project adoption

The starter SHALL take a business brief through a reviewed initial design, a runnable Python 3.14 service and a separately adopted baseline. It SHALL distinguish confirmed decisions from proposed bindings and gaps at each step.

#### Scenario: An empty project has one user outcome

- **WHEN** a maintainer starts with an empty repository and asks to lend a book
- **THEN** the brief identifies the authorized actor, owner, operation, atomic outcome, failure and retry promises, alternatives and decisions needed before coding
- **AND** no example approval or invented database observation can complete a project check.

#### Scenario: A runnable service awaits adoption

- **WHEN** the approved first slice runs against real PostgreSQL and the project has no accepted settings
- **THEN** a developer can exercise it independently of the checker and inspect proposed project bindings with evidence
- **AND** feature readiness stays incomplete until independent review and maintainer adoption identify the first accepted base.

### Requirement: Demonstrate a decision independent of transport and storage

The reference SHALL expose the lending decision to isolated tests and use it in the real application path. Independent review SHALL establish where the rule lives, which operation invokes it and which adapters translate its inputs and outcomes.

#### Scenario: A reader loses permission

- **WHEN** an isolated test changes only the reader's eligibility
- **THEN** production domain behavior changes from permission to refusal without importing the web stack, persistence or Harness
- **AND** the application with substitute ports and the real HTTP path agree on the decision.

#### Scenario: A passing endpoint conceals a displaced rule

- **WHEN** the repository alone decides eligibility and the application ignores the independently tested rule
- **THEN** conformance review rejects the implementation with the actual invocation path even if the HTTP tests pass.

### Requirement: Enforce Python boundaries and measure dependencies

The profile SHALL verify layer direction, public entries, composition boundaries and dependency cycles. It SHALL report per-function complexity separately from distinct imported business contexts and apply the adopted budget severity.

#### Scenario: An apparently harmless dependency closes a cycle

- **WHEN** approved type-only references point in both directions between two modules
- **THEN** verification reports a cycle with both source witnesses and counts each distinct target once regardless of symbol count.

#### Scenario: An adapter bypasses the intended application boundary

- **WHEN** separate cases import another module's implementation, wire a runtime dependency outside composition, import a sibling consumer's bootstrap, or let HTTP code reach a container to commit directly
- **THEN** each demonstrated bypass blocks with its evidence, including the case without an infrastructure import
- **AND** an unresolved required dispatch is incomplete.

#### Scenario: A measured excess has two policy levels

- **WHEN** the same measured excess is checked first as an ordinary warning and then against an approved hard limit
- **THEN** the first result remains visible for independent disposition and the second blocks verification.

### Requirement: Lend the last copy once

The reference SHALL use the authenticated reader, current borrowing rights and availability to decide issuance. A successful command SHALL commit one loan, one durable successful attempt and one corresponding outbox event together. Rejected requests and confirmed rollbacks SHALL leave none of their staged effects.

#### Scenario: A reader receives a refusal

- **WHEN** separate requests omit authentication, lack borrowing rights, identify a missing copy or target an unavailable copy
- **THEN** the responses are respectively 401, 403, 404 and 409 with unchanged business state
- **AND** a submitted actor field cannot confer another reader's rights and a refused key can be retried after the condition changes.

#### Scenario: Two readers want the last copy

- **WHEN** eligible readers compete with distinct keys in both proven acquisition orders
- **THEN** exactly one receives 201 after commit and the other receives 409
- **AND** the receipt, loan, attempt and event identify the same winner and copy with no loser residue.

#### Scenario: A staged write fails

- **WHEN** a separate fault interrupts the command after each staged effect or immediately before completion
- **THEN** fresh observation finds the original state and no successful response escaped.

### Requirement: Recover the original result by authenticated attempt

The reference SHALL scope a key by authenticated reader and operation, bind it to the request and prevent duplicate effects. An unresolved database commit SHALL yield an unconfirmed 503 when HTTP remains available. An empty read alone SHALL NOT establish rollback.

#### Scenario: The database acknowledgement is lost and the service restarts

- **WHEN** issuance commits, its database acknowledgement is lost with HTTP still open and the reader retries after restart and loss of borrowing eligibility
- **THEN** the initial response is an unconfirmed 503 and the retry returns 201 and the original persisted receipt without another event or loan
- **AND** reuse of that key for a different copy yields 409 without a receipt.

#### Scenario: The original transaction commits late

- **WHEN** a reader receives an unconfirmed 503, an immediate independent read is empty and a same-key retry overlaps the unresolved original issuance
- **THEN** the retry cannot claim rollback or perform a second issuance while the first can commit
- **AND** once the original commits, retrying yields 201 with its receipt and exactly one loan, successful attempt and issuance event.

#### Scenario: The original transaction ultimately rolls back

- **WHEN** a reader receives an unconfirmed 503, a fresh read sees no attempt and the original issuance rolls back while the same-key retry waits
- **THEN** the key becomes usable again and the retry reevaluates permission and availability
- **AND** with rights and availability preserved it returns 201, with exactly one loan, successful attempt and issuance event, all from the retry.

#### Scenario: Only the HTTP response is lost

- **WHEN** the service confirms the commit and the response is lost before reaching the client
- **THEN** the client observes a transport failure without an HTTP status
- **AND** retrying with the same key returns 201 with the original receipt and no additional loan, successful attempt or event.

#### Scenario: A duplicate is already in flight

- **WHEN** identical authenticated requests overlap before the first commit
- **THEN** both successful responses identify the one recorded result and one event
- **AND** another reader using the same textual key cannot retrieve that result.

### Requirement: Verify typed query results and their consistency boundary

The profile SHALL support query ports returning typed projections without requiring a write UoW or aggregate hydration. It SHALL check mappings on real data and prove that both page and total cover only the authenticated reader's active loans on one snapshot.

#### Scenario: Two readers share the loan table

- **WHEN** two authenticated readers with different active loan counts each list all pages of their interleaved loans
- **THEN** each receives 200, exactly their own active loans and their own total on every page
- **AND** separate controls dropping only the page filter or only the count filter each fail verification. Reads leave loans, attempts and events unchanged.

#### Scenario: The caller has no authenticated identity

- **WHEN** an unauthenticated caller requests the loan list
- **THEN** the response is 401 without a page or total and loans, attempts and events remain unchanged.

#### Scenario: A return occurs during pagination

- **WHEN** a loan is returned between the independent page and count statements
- **THEN** the reader's page and total agree on one snapshot and a later read reflects the return
- **AND** an unavailable Catalog title affects only the label and leaves lending state unchanged.

#### Scenario: Types alone cannot establish meaning

- **WHEN** controls swap two same-typed fields, misread a nullable time, duplicate a row or classify a returned loan as active
- **THEN** each fails a real-row mapping or boundary example comparing the projected result to the intended domain decision.

### Requirement: Verify the public surface in each supported configuration

The profile SHALL distinguish published operations, registered endpoints and exercised requests. It SHALL validate declared exposure, contract freshness, compatibility and actual consumer use independently.

#### Scenario: Export and runtime use different flags

- **WHEN** a documented route exists only with a feature enabled and a hidden write endpoint is registered in normal operation
- **THEN** the report shows both configurations, including the hidden endpoint's ownership and execution obligations
- **AND** an unauthorized discrepancy blocks and missing required executions remain incomplete.

#### Scenario: A consumer still builds

- **WHEN** separate controls leave a generated client stale or remove a guaranteed response field unused by the example caller
- **THEN** freshness and compatibility respectively fail even when the caller compiles.

### Requirement: Compare bounded behavior and expose operational costs

Qualification SHALL repeat the reference scenarios on identical inputs before testing changes. It SHALL associate results with actors and attempts, expose missing observations and record SQL and transaction counts, lock waits and external calls inside transactions without introducing unapproved timing limits.

#### Scenario: A convincing total hides wrong attribution

- **WHEN** the total remains twelve but the two readers' expected counts of five and seven become six and six, or two valid receipts exchange keys
- **THEN** comparison rejects each changed association despite matching totals
- **AND** a missing observation or unexplained difference between identical trials prevents a successful comparison.

#### Scenario: A query runs once per loan

- **WHEN** the reader lists one and twenty loans under controlled data and an injected variant fetches each title separately
- **THEN** the report exposes the per-operation growth, transactions, observed waits and any external call during a transaction for review.

### Requirement: Qualify an ordinary second command after adoption

The reference SHALL complete a separate reviewed return feature under the adopted Lending owner and UoW. Qualification SHALL measure manual duplication and demonstrate independent clean-checkout local and CI verification using the installed tooling.

#### Scenario: A return requires the authenticated borrower

- **WHEN** an unauthenticated caller attempts return, another reader supplies the borrower's loan ID and key for the first time in their own scope, or that reader requests a missing loan with an unused key
- **THEN** the first request yields 401 and the other two yield indistinguishable 404 responses, including after the borrower has returned the loan
- **AND** no refusal reveals a receipt or changes a loan, successful attempt or event.

#### Scenario: The borrower returns a loan and reuses a key

- **WHEN** the borrower returns an active loan, repeats that request and then reuses its successful return key for a different loan ID
- **THEN** the first two responses are 200 with the same return receipt and the changed request yields 409 without a receipt or effect
- **AND** the other loan stays unchanged, the original issuance receipt remains recoverable and a fresh key for the closed loan yields 409.

#### Scenario: Two returns overlap

- **WHEN** the borrower races two returns for one active loan, once with identical keys and once with distinct keys, in both proven acquisition orders
- **THEN** identical keys yield two 200 responses with the same receipt, while distinct keys yield one 200 and one 409 without a receipt for the loser
- **AND** each trial commits exactly one closure, one successful return attempt and one return event.

#### Scenario: Review the actual cost of return

- **WHEN** an independent reviewer checks the accepted base, approved obligations, implementation diff, both verification jobs and joined result
- **THEN** the report separates new decisions and fixtures from generated changes, unresolved facts and manually duplicated facts with counts and paths
- **AND** required manual re-entry of any reliably derivable fact fails qualification. Acceptance, model synchronization and archival remain traceable to that feature.
