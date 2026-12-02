# Proposal

## Why

Phase 4 can check imports and budgets in committed TypeScript. It cannot yet tell whether Catalog directly changed a copy's shelf, whether the React screen still understands the backend, or whether the maintainer approved the move before it was implemented. A library makes all three questions observable. A transfer that loses a copy on refusal can pass both the import graph and the typechecker.

## What Changes

- Deliver a reusable greenfield TypeScript backend and React profile. Guide the maintainer through workspace discovery, domain boundaries, write owners and public contracts. Record the reviewed inputs in Git.
- Supply a runnable, synthetic library inside the Harness repository. Its **baseline** accepts a physical copy of a known title onto a shelf and displays a shelf in React. Catalog owns bibliographic records. Storage owns physical copies, shelves, capacity and placement.
- Demonstrate Clean Architecture in the baseline intake. The Storage domain decides capacity, the application command owns its Unit of Work and PostgreSQL implements the transaction-scoped ports. Onboarding binds this shared rule to the consuming project.
- Provide authoritative read-only book and shelf directories through the API. Make the server composition root and reusable PostgreSQL transaction machinery explicit. Demonstrate extension by a second owner in a disposable control.
- Organize the reference server by business owner under `src/modules/`. Put each HTTP adapter beside the owner's use cases and compose their public route registrations in `src/app/`. Provide a reusable `createUnitOfWork` that both owners can bind to their own repositories and completion rules.
- Make the example a guide to testing each layer. Map the 23 tests reported at standalone library revision `8c461ca` to their guarantees, retain the regressions, add missing application and adapter coverage, and document focused and full CI commands. Present the reorganized application for separate maintainer acceptance.
- Require a versioned migration tool for each PostgreSQL or SQLite store used by a project adopting the profile. Record the engine, tool, versioned inputs and deployment command. Demonstrate first installation and in-place upgrade on the PostgreSQL library, including an existing version 1 database with a physical copy.
- Configure a linter and formatter in the reference library and exercise both from a clean checkout and CI. The current comparison revision for this amendment is standalone library `bdea48a7`.
- Take exactly one new library feature through the supported OpenSpec workflow: moving an existing copy between shelves. After success it appears exactly once on the destination. If the destination is full, the user sees the refusal and the copy stays on its original shelf.
- Extend the existing check and report with writer ownership, generated contract freshness, compatibility and typechecking of a real React consumer. Exercise Apply, conformance, acceptance and archive on retained Git revisions. The versioned profile also runs directly in CI.
- Use this pilot to collect ordinary implementation and review evidence. The comparative benchmark remains a Phase 6 decision for the maintainer.

## Capabilities

### New Capabilities

- `greenfield-typescript-profile` packages the onboarding, checks and lifecycle integration for a new TypeScript/React project and demonstrates them on the library.

### Modified Capabilities

- `project-constitution` gains UOW-01 for every adopting project with transactional persistence, including commands that make one write. Publish the next catalog revision through GOV-01.

The profile implements the existing project-policy-resolution, architecture-verification and change-assurance contracts. Their canonical requirements continue to govern adoption, report precedence and decision authority.

## Impact

The implementation extends the existing driver and profile adapters, adds a pinned profile toolchain, and supplies a small backend, React client and executable fixture histories. The Harness repository keeps its [adopted Phase 4 checker and rules](https://github.com/alta7700/architecture-harness/blob/707326460e2beebe409b4461c6a6045e62845d03/docs/adr/0003-core-check-adoption.md). This proposal requests approval of the Phase 5 design. The library's profile adoption, transfer design approval and transfer acceptance have their own decision points.
