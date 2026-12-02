## ADDED Requirements

### Requirement: Application commands own a local Unit of Work

For adopting projects with a transactional store, UOW-01 SHALL require each command changing persistent business state to use one owner-local Unit of Work per atomic outcome, even for one write. Participating repositories SHALL share its transaction. The infrastructure adapter SHALL own completion, rollback and release, and expose success only after commit. Mutable write preconditions SHALL remain protected through commit.

#### Scenario: An ORM supplies the transaction boundary

- **WHEN** a project uses a framework Unit of Work with these guarantees and calls a different owner through its public operation
- **THEN** the framework implementation satisfies the rule and each owner retains its declared consistency boundary.

#### Scenario: A single write and a later second write

- **WHEN** an owning context runs a command with one persistent change and later extends the same atomic outcome with a second repository operation
- **THEN** the command uses the application boundary in both versions and all participating operations commit together. A failure injected after a write and before commit leaves none of that command's changes visible from a fresh transaction.

#### Scenario: Concurrent commands depend on mutable state

- **WHEN** two local commands independently attempt to consume the same last available resource
- **THEN** the documented concurrency guarantee holds through commit. Fresh reads show at most one successful consumption and a losing command leaves no partial change.

#### Scenario: A project binds the transaction rule

- **WHEN** a project adopts the catalog revision containing UOW-01
- **THEN** its binding identifies the transactional stores, owning commands, Unit of Work ports or framework equivalents, adapters and executable evidence. A demonstrated write outside the required transaction blocks acceptance. Missing evidence of participation makes verification incomplete. An ordinary query can pass without opening a command transaction.

#### Scenario: An atomic outcome is refused or commit acknowledgement is lost

- **WHEN** a business refusal guarantees no change after work was staged
- **THEN** the Unit of Work discards the staged changes before returning that refusal. When the transaction outcome instead becomes unknown during commit, the application reports an unconfirmed outcome and never claims success or a known rollback.
