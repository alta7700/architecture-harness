# Move a physical copy between shelves

## Why

A librarian has already registered a physical copy and wants its inventory number to follow it to another shelf. Today the desk offers intake, which creates a second inventory number. A librarian working from an old shelf view could also move an item that a colleague has just put elsewhere.

## What Changes

- Select a physical copy on its current shelf, choose a different destination, and submit one move. A successful move preserves the copy and book IDs and changes its single placement.
- The maintainer chose a source precondition. If the screen showed A but the copy is now on B, an A-to-C request reports a conflict. The copy stays on B. When the expected source matches and the destination is full, the request reports a capacity refusal and preserves the source.
- Intake and move share the destination's last available place. A fresh read shows the winner and the losing request's promised outcome.
- The [design](design.md) proposes the public request, refusal precedence, response to an uncertain commit and evidence required for acceptance. The [obligation inventory](obligations.json) identifies the parts for maintainer approval.

## Capabilities

### New Capabilities

- `copy-placement` covers moving one registered copy, capacity under contention, and displaying or reconciling its placement.

### Modified Capabilities

The accepted application predates the library's first canonical OpenSpec capability.

## Impact

Storage gains one command, an owner-local HTTP operation and a PostgreSQL repository operation inside its Unit of Work. The React desk gains an action on each copy. Its types come from the revised backend contract. The accepted layout already represents one placement per copy. The feature needs no schema migration, new owner, runtime dependency or Catalog write. Lending and returns are separate features.
