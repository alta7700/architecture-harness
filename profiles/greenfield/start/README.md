# Start a new project

Give your agent the first user outcome and a directory for the project. Start here with an empty Git repository. The supported first run uses npm workspaces with a TypeScript Hono/OpenAPI backend, PostgreSQL and a React client or an [Astro storefront](../astro/README.md). An Astro project may also have a separately built React application. Read the [tool selection guide](tools.md) and [cross-module design guide](../../../docs/architecture/module-interactions.md) before choosing boundaries. The [reference library](../../../examples/library/README.md) shows a working architecture. Its project decisions belong to its own Git history.

Put the reviewed revision of this guide in the new project's `AGENTS.md` at the brief checkpoint. Use a permanent link of the form `https://github.com/alta7700/architecture-harness/blob/<full-kit-commit>/profiles/greenfield/start/README.md`. Point the next agent to the project brief, its real settings and its current OpenSpec change as they become available. An agent joining the project can then recover the decisions from the checkout.

Projects with a separately mounted multi-page React admin can adopt the [React navigation contract](../navigation/README.md) and its browser verification.

## Before code

1. Run `git init -b dev` in the empty directory. Record the one-sentence user outcome in `architecture/brief.md` and commit it. An unborn branch has no revision to inspect. Running discovery on a brief-only commit returns 2 because the workspace evidence is missing.
2. Propose the smallest **working initial application** that can supply actual contract, write and transaction evidence. List the backend and client entry points, each real table, its one owner, each public route and each persistent command. Mark what exists now and what the first feature will introduce. If the owner wants a read-only scaffold first, deliver that stage and report the missing transactional evidence.
3. Put the owner's decision in one short brief, using the form below. A reviewer challenges the boundary, failure semantics and alternatives. Present the reviewed revision to the owner, then record who authorized what and why before implementing. Handle a material question in the brief, or when it arises later at review. Keep technical evidence one link away.

| Decision on this revision | Example |
| --- | --- |
| What the user can do | A workshop clerk opens a ticket for a registered device. |
| Who decides and who writes | Equipment owns device status. Repairs owns eligibility and persists its ticket. Repairs needs a synchronous status read and opens its own local transaction. |
| Confirmed refusal and unknown outcome | A retired device produces a named refusal and zero new tickets. After a lost reply look up the original ticket ID. If the result is still ambiguous, keep it unresolved. |
| Choice and consequence | Use the status at lookup time for this version. A guarantee against simultaneous retirement would require a different design. |
| What the owner signs off | List obligation IDs and versions, links to exact guarantees, design commit, review and the specific reason for the choice. Record the decision before the affected code. |

An edit that changes meaning or leaves doubt returns to the owner. An independent reviewer can confirm an editorial change or close an ordinary warning with a reason. The [Constitution](../../../docs/constitution/README.md) assigns authority over exceptions, hard limits and acceptance. A trial conducted under a delegation records the delegates by name and cites its scope.

## Build and accept the initial application

Create the agreed workspaces and lock, versioned schema and deployment command. Put each policy rule in its owning module and give each persistent command its owner-local Unit of Work. Include real callers from the selected frontends, registered HTTP operations, generated OpenAPI and client types. Keep enough source and Git history to reproduce every revision.

Use the [installation and CI instructions](consumer.md) to install the pinned driver and tools outside the project. For a new development and production environment, follow the [delivery setup](../delivery/README.md) for the first push, default branch, protected workflows and promotion. Run discovery on the actual application commit. Compare the workspace candidates and their resolver inputs to the design. Resolve ambiguity with the owner. Independently test the initial user behavior, refusal and database effects, then record acceptance of the initial application SHA.

### Bind the application that exists

Make one reviewed settings commit (the origin) before the maintainer's adoption commit. The installer supplies only distribution metadata and the driver shrinkwrap. Author all project-specific settings from this checkout. See the [binding field guide](bindings.md).

| Checkpoint | Inputs that must exist | Expected observation |
| --- | --- | --- |
| Initial application | Real workspaces, routes, generated files, deployed schema, owner-local commands and tests | Discovery locates the backend and each selected frontend. The full project check still needs adoption. |
| Settings origin | Source-derived owners, operations, schemas, scoped probes, tool pins and workspace inputs | Review the entire diff. A project check on the origin alone returns 2. |
| Adoption | Independent review of the exact origin and a separate maintainer decision in `.architecture/adoption.json` | Run an installed baseline check with base equal to head and no feature ID. Inspect every required result, both transaction probes and all warnings. |
| Feature admission | Native OpenSpec proposal, design, delta spec and tasks, versioned obligations and any exact public contract. Independent review precedes the separate approval commit on the accepted base | `gate apply` checks the real baseline and the approved selectors before feature code. |
| Feature and closure | User-visible behavior and refusal, durable effect, mechanical report, independent verdict, owner acceptance, model commit and archive locator | Run `check`, `gate accept-readiness` and `gate archive` on their respective commits. Replay archive at the relocated change. |

For a new command, plan the protected settings delta and its probe before implementing it. The pinned runner probes every command already bound at Apply. Where a command has no callable implementation, keep that verification incomplete and agree a staged admission. The workshop's first feature changes the outcome of an existing operation, so both admission and post-code verification have actual inputs. A check against a missing or ambiguous owner remains incomplete.

## Run one feature

Initialize OpenSpec 2.2.0 for the consumer and use a local change for the feature. Run `openspec new change <id>` on the project's OpenSpec root and follow its proposal, design, specs and task instructions. Put `obligations.json` in that change. Each obligation has an ID, version and selectors for complete requirement sections or JSON Pointers. Include the accepted application commit. For an HTTP guarantee, also commit the approved contract in the change. Review the actual text and types each selector resolves to, including referenced schemas.

Commit the design, independent review and maintainer approval **separately**. The protected base must already contain the feature checkpoint; a reviewer cannot retroactively qualify implementation written first. Put the chosen change ID in `.architecture/active-change` on that base for the single-feature CI path. The checker reads the base and head from the project history. Run Apply with the admitted checkpoint. Exercise success and refusal against the real public API and observe durable state independently. Record the portable mechanical report, an independent verdict and reasoned warning dispositions before asking for feature acceptance.

After acceptance, record it separately. Synchronize the model with the accepted business values and a reason. Link its full Git commit and path in the active change's `model-sync.json`. Check the archive gate, run the native OpenSpec archive and check the same gate at the relocated revision. The [decision record instructions](decisions.md) give the file names, fields and digest commands for this sequence. The comparative benchmark begins when the owner decides the workflow is mature enough.

For a worked project with its own Git history, see the [workshop replay, owner decisions and real CI outcomes](../../../examples/workshop-history/README.md).
