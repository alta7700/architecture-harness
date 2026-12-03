# Standalone library profile proposal

The maintainer accepted the Phase 5 checker at `7cf05a25588643a894a562ae9a52cb348cf24f7f`. The library proposes its own configuration at `c34633e64297e15098756adfcca6b8c1a48ff4e2` on the bundle ref `profile-onboarding`. Its comparison point is the synchronized Storage UoW decision at `7f857202c3980c0ddb243d14d73aba9372d0d736`. The maintainer subsequently adopted this proposal. The six-file proposal adds the runner locator and lock, project policy, ownership inventory, HTTP binding and transaction probes. Application code and the five approved version 1 transfer obligations have the same blobs as at that comparison point.

## Adopted inputs

| Input | Effect |
| --- | --- |
| [Project policy](../../../../examples/library/.architecture/project.json) | Covers the complete backend and React source roots. Ten named contexts describe the owners, shared components and assembly points. Only the backend process entry may import the shared pool factory. The application assembles modules through public entries. Owner HTTP handlers may use application contracts and the shared HTTP protocol. Owner repositories may use domain and application contracts and the shared PostgreSQL component. Domain code cannot import an adapter. |
| [Write ownership](../../../../examples/library/.architecture/ownership.json) | Catalog owns `catalog.books`. Storage owns `storage.shelves` and `storage.copies`. The checker reads the migrated PostgreSQL catalog, foreign keys, both migration histories and the approved migration sources. An unclassified write leaves verification incomplete. |
| [HTTP contract](../../../../examples/library/.architecture/contracts.json) | The Hono entry and registry must account for the book directory, shelf directory, shelf view and copy intake. Generated OpenAPI and client types must agree with the registry and the React caller. The move operation belongs to the separately approved feature. |
| [Transactions](../../../../examples/library/.architecture/transaction-probes.json) | The existing Storage UoW binding identifies intake. Its probes exercise the actual command, verify its SQL participants and observe the committed outcome on PostgreSQL. The disposable probe role can lock a shelf and insert a copy. Its grants are scoped to the required Storage columns. The existing migration binding uses `npm run db:migrate` with node-pg-migrate 9.0.0. |
| [Runner locator](../../../../examples/library/.architecture/runner.json) | The accepted producer identifies both npm archives by SHA-256. The installed runner, runner shrinkwrap, tool content and tool shrinkwrap have separate pins. The hosted job can rebuild the accepted archives from source after a CI artifact expires. |

Coupling above two distinct imported contexts per business module and cyclomatic complexity above ten per function in the backend or browser generate warnings. The observed coupling is two for each owner (Postgres and Protocol). The maximum complexity is four for the backend and fifteen for `ShelfDesk`. The proposal has no hard budgets, exceptions or policy amendments.

## Reproduce the review

From the Harness checkout, inspect the standalone candidate and its exact diff.

```sh
(cd examples/library-history && shasum -a 256 -c library.bundle.sha256)
git clone -b profile-onboarding examples/library-history/library.bundle /tmp/library-profile-review
git -C /tmp/library-profile-review diff --stat origin/storage-uow-adoption HEAD
git -C /tmp/library-profile-review diff origin/storage-uow-adoption HEAD -- .architecture/project.json
```

The [hosted job](../../../../.github/workflows/library-onboarding.yml) builds both archives from the accepted producer, migrates a fresh PostgreSQL 18 database using the candidate and installs the archives in a separate consumer. To repeat the checks locally, use Node 24.18.0, npm 11.16.0, Docker and a fresh disposable PostgreSQL 18 database. Run `npm ci --ignore-scripts` and `npm run db:migrate` in the standalone checkout with `DATABASE_URL` set to that database. From Harness, set `HARNESS_POSTGRES_URL` to the same URL and run the following command using the two archives from the [accepted distribution](https://github.com/alta7700/architecture-harness/actions/runs/47181693954/artifacts/15763347233).

```sh
node scripts/verify-library-onboarding.mjs /path/to/accepted-archives /path/to/evidence
```

| Observation | Expected process exit and evidence |
| --- | --- |
| Workspace discovery at the proposed Git revision | 0. One Node backend and one React workspace, each with its own resolver. |
| Transfer Apply at the proposed Git revision | 2. The real library lacks a maintainer adoption decision. |
| Baseline in a disposable clone with a synthetic decision | 0. All nine required rows for six rules report, with the browser complexity warning. |
| Apply in that disposable clone | 0. The checker resolves 22 selectors across the five approved obligations from the real design, review and decision. |
| Storage HTTP handler imports the Storage SQL repository | 1. The dependency check identifies the forbidden import and its source line. |
| Catalog SQL repository imports the PostgreSQL pool factory | 1. The dependency check blocks a repository from constructing its own pool. |
| Candidate edits the tool pin, drops coverage and replaces the contract script | 1. Governance identifies the protected project policy and package manifest. |

The rehearsal creates its synthetic decision and the control commits only in a temporary clone. The bundle preserves the original named refs and contains the proposal without a project-adoption decision.

## Independent verdict

On 2026-12-03 the independent onboarding reviewer recommended adoption of standalone `c34633e64297e15098756adfcca6b8c1a48ff4e2`. Its Git tree `e8750f92fa7e24befd2f92df480d78c64c7424fc` matches the library mirror at Harness revision `9df3fa83f651d861e9ecd3bebe3611041e040cbe`. The reviewer traced the sixteen allowed context edges to actual imports, verified the checker pins and compared the full configuration diff with the agreed application, transaction binding and transfer design.

The initial review of `df2cb05` found that a Catalog repository could import the pool factory and that the disposable database role had excess privileges. The revised layer map blocks the import, and the scoped grants still exercise all three intake transaction outcomes. The reviewer reproduced the dependency violation with the installed checker and compared all seven local and hosted reports. The Git pairs and observations matched after normalizing platform labels and disposable database names. The reviewer retained the existing `ShelfDesk` complexity warning for reconsideration when the transfer changes that component. No exception, hard limit or future binding amendment is proposed. [Hosted run](https://github.com/alta7700/architecture-harness/actions/runs/47191581972) · [Evidence ZIP](https://github.com/alta7700/architecture-harness/actions/runs/47191581972/artifacts/15768253318)

The ZIP SHA-256 is `e1c1493ed2914136dea2d83030c9a1c88a94f370e0b03841a854cd4e1b4dac79`. The separate Harness conformance job passed on the same PR revision. Its two adverse fixture jobs propagated their expected raw exits, 1 for a forbidden import and 2 for incomplete coverage. [Harness verification](https://github.com/alta7700/architecture-harness/actions/runs/47191581904)

## Maintainer adoption

The maintainer approved the exact reviewed library origin `c34633e64297e15098756adfcca6b8c1a48ff4e2`. The [decision](../../../../examples/library/.architecture/adoption.json) is the only file added in standalone commit `d8b576c4f89610c43f9797ca6152305c1c8fa9b7`, retained on `profile-adoption`. The installed `7cf05a2` checker ran `gate apply` with that decision as both base and head against the live migrated database. It returned 0 with all 22 selectors and the previously reviewed browser warning before the first transfer implementation change.
