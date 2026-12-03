# copy-placement Specification

## Purpose

Let a librarian move one registered physical copy to another shelf while preserving inventory identity, the capacity of each shelf and a colleague's intervening change of placement.

## Requirements

### Requirement: Move a registered physical copy

Storage SHALL own the move. A valid command SHALL identify the physical copy, its expected source shelf and a different destination shelf. On success it SHALL change only that copy's placement and return its existing inventory ID and destination after commit. The four accepted intake and read operations SHALL retain their public guarantees.

#### Scenario: One of two copies of one title is moved

- **WHEN** A contains two copies of the same book and the librarian moves the selected copy from A to B with space
- **THEN** the API returns 200 with that copy ID and B's shelf ID. Fresh reads show that copy once on B and absent from A. Its book ID, its sibling on A and every other placement are preserved.

### Requirement: Refuse invalid or conflicting moves

The public operation SHALL implement the request, outcomes and validation order in the approved move contract. A known refusal SHALL leave all placements untouched by that command.

#### Scenario: The expected source is stale

- **WHEN** another librarian has moved the copy from A to B and the old screen requests A to C
- **THEN** the operation returns 409 with COPY_MOVED and performs no write, including when C is full. With no further writers, a fresh read finds the copy on B.

#### Scenario: The destination is full

- **WHEN** the copy is still on the expected source and the destination has reached capacity
- **THEN** the operation returns 409 with SHELF_FULL. Reads after the refusal show the original contents of both shelves, including the selected copy on the source.

#### Scenario: Input is invalid or an entity cannot be found

- **WHEN** the request is malformed or names the same expected source and destination
- **THEN** it returns 400 with INVALID_REQUEST. For otherwise valid input an unknown copy returns 404 with COPY_UNKNOWN. With the expected source satisfied, an unknown destination returns 404 with SHELF_UNKNOWN.

### Requirement: Serialize competing placement changes

Concurrent moves and intakes SHALL preserve capacity and a single placement per physical copy. Each move SHALL evaluate its source precondition against the current locked placement.

#### Scenario: Two moves compete for the final place

- **WHEN** two different source copies are moved concurrently to a destination with one place left
- **THEN** one move returns 200 and one returns 409 SHELF_FULL. The winner occupies the final place and the loser is still on its original shelf.

#### Scenario: Move and intake compete for the final place

- **WHEN** a move and an intake of a new copy compete for the final place
- **THEN** one succeeds and one returns 409 SHELF_FULL. A refused move keeps the copy on its source. A refused intake creates no copy. The destination contains exactly its capacity.

#### Scenario: Two librarians act on the same copy

- **WHEN** two concurrent requests expect A and select two different destinations with space
- **THEN** one succeeds and the other returns 409 COPY_MOVED. A repeat of the original request after success also returns COPY_MOVED while the copy remains on the destination.

### Requirement: Show the observed placement and reconcile uncertain moves

The desk SHALL identify the selected physical copy and destination, show the result in Russian and refresh authoritative shelf contents. An unconfirmed write SHALL remain distinguishable from a known refusal. The client SHALL reconcile from fresh reads before offering another move of that copy and SHALL never automatically repeat the command.

#### Scenario: A librarian moves a copy or receives a refusal

- **WHEN** the librarian submits a move from a copy's shelf card
- **THEN** the desk shows the confirmed destination on success, the capacity refusal for SHELF_FULL, or a stale-view message for COPY_MOVED. A fresh shelf view supplies the next action's expected source.

#### Scenario: The response is lost

- **WHEN** the server may have committed but the client gets a technical failure, loses the response or reloads during submission
- **THEN** the desk preserves the pending copy and both shelf IDs, makes no automatic second submission and reads both shelves afresh. A failed or contradictory read leaves the outcome unconfirmed. The screen reports the placement it can actually observe.
