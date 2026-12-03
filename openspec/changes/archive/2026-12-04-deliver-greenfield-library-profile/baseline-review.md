# Library application checkpoint

On 2026-12-03 the maintainer accepted standalone revision `a617fd9b920a1b71bd33f2aeed3773142e9bf390` as the starting application. The [acceptance decision](../../../../examples/library/architecture/decisions/accept-library-baseline.md) and [baseline model](../../../../examples/library/architecture/model.json) are retained at library commit `175dc1d585470acc6736734584fd3f2db0eb201a` on `application-acceptance`. Its parent is the reviewed application on `baseline`. The [migration and code-quality checkpoint](#versioned-migrations-and-code-quality-checkpoint) records the evidence. The maintainer requested a separately reviewed transfer design before implementation. Profile runner and policy adoption remain open under task 2.4.

The maintainer approved the outer design at `137860d`. This checkpoint presents the running intake and shelf application for a separate decision. Task 1.3 covers this behavior. Runner onboarding and adoption (2.4), the versioned transfer design (3.1) and feature acceptance each have their own later decision.

| Input | Revision |
| --- | --- |
| Harness source and baseline CI | [d44b061](https://github.com/alta7700/architecture-harness/commit/d44b06176ec0909c4d834b3f582538d99f3654c0) |
| Library source in its own Git history | `aa1c28ad7188437ca1888c27944a828d67139c45` on `functional-baseline` |
| Library tree in both repositories | `90071b68ce2611204939d4bb3ecdf0d15f7f2576` |

## Reproduce the original functional checkpoint

From the Harness checkout run the following commands. The first checks the bundle bytes. The next two restore the independent library and identify its revision and tree. The library [README](../../../../examples/library/README.md) contains the database, build, start and test commands.

```sh
(cd examples/library-history && shasum -a 256 -c library.bundle.sha256)
git clone --branch functional-baseline examples/library-history/library.bundle /tmp/library-baseline
git -C /tmp/library-baseline rev-parse HEAD 'HEAD^{tree}'
```

Open the library, accept two copies of the same title on the same shelf, and reload the page. Both inventory numbers remain visible. Selecting a different shelf reads its own contents. The fixed reference collection contains synthetic books and shelves. Copies are created through the public operation.

## Verification

- A clean clone from the retained bundle built with Node 24.18.0. The backend registry reproduced the committed OpenAPI document and generated types. Both TypeScript projects compiled, including the React caller.
- The integration suite passed against PostgreSQL 18.3 and Chromium. It accepted two copies of one title through the browser and found both numbers after reload. It also checked the narrow viewport and an independent shelf. Against a shelf of capacity two, three HTTP requests produced two 201 responses and one 409 with `SHELF_FULL`. Reapplying setup and reading through a new database pool preserved the two records.
- The application registry exposes the two baseline operations. The proposed move URL returned 404. The source registers intake and shelf viewing only.
- The adopted Harness checker at `ae3e46f` checked `7073264 → d44b061` for `pr-6` and exited 0 with the three previously reviewed complexity warnings in Harness core, driver and profile.
- Hosted CI passed the library job with PostgreSQL and Chromium and the Harness accepted-base project check on the application revision. [Library CI](https://github.com/alta7700/architecture-harness/actions/runs/46750419782/job/143011671310) · [Project conformance](https://github.com/alta7700/architecture-harness/actions/runs/46750420172/job/143011672239)

## Independent implementation review

**Ready for maintainer approval at d44b061.** The independent reviewer examined the final library tree against the approved design, installed from a clean Git archive, rebuilt the application and passed all four tests. Eleven independent JSON Schema examples checked the path, intake body and public response shapes, including ordinary, Unicode and invalid identifiers.

| Finding | Verified resolution |
| --- | --- |
| The database rejected a zero byte in a book or shelf identifier, producing HTTP 500 for an invalid request. | The shared input schema returns 400 with `INVALID_REQUEST` before the database call. The HTTP regression checks both JSON fields and the encoded shelf path. |
| The OpenAPI generator included a JavaScript regex flag in the published pattern, invalidating ordinary identifiers. | The published pattern accepts library and Unicode identifiers and rejects zero bytes. A regression test interprets the committed pattern independently of the generator. |

The reviewer restarted the real server and found two copies of one title on their respective shelves in React. A full shelf refused intake and retained its contents. In a separate last-slot check the reviewer observed PostgreSQL blocking the second session on the first writer's shelf lock. After the first transaction committed, the second request received 409 and a fresh read showed one copy. These observations cover intake at this checkpoint.

**Application acceptance reopened.** This report preserves the behavioral evidence for library revision `aa1c28ad7188437ca1888c27944a828d67139c45`. The maintainer requested a DDD reference implementation with an application-owned Unit of Work. Task 1.3 now requires a new application revision, implementation review and maintainer acceptance. The [amended design review](design-review.md#unit-of-work-amendment) records the current decision point.

## Revised reference application

The maintainer approved the [amended design](https://github.com/alta7700/architecture-harness/commit/3f0f152a3a93c6a7e6138400b8b8d0230879822a). The revised application retains the two public operations and adds the technical intake failure to the generated contract. Its README links the HTTP route, application command, domain decision, transaction port, PostgreSQL adapter and bootstrap in execution order.

| Input | Revision or evidence |
| --- | --- |
| Source in the Harness PR | [2a3a8c9](https://github.com/alta7700/architecture-harness/commit/2a3a8c92f4ddac6f828644cea652ff3c7baeba06) |
| Separate library history, branch `uow-baseline` | `21880cbf96cb78d38bc6a1f3da2b2535808cf6bf`, parent `aa1c28ad7188437ca1888c27944a828d67139c45` |
| Library tree in both histories | `85d3df577ae1fba8b3b1b4327a649366b4cd4224` |

### Reproduce this revision

```sh
(cd examples/library-history && shasum -a 256 -c library.bundle.sha256)
git clone --branch uow-baseline examples/library-history/library.bundle /tmp/library-uow
git -C /tmp/library-uow rev-parse HEAD 'HEAD^{tree}' 'HEAD^'
```

Follow the [library instructions](../../../../examples/library/README.md) to start and test the checkout. The verified clone passed `npm ci`, `npm run contracts -- --check`, `npm run build` and `npm test` with Node 24.18.0, PostgreSQL 18.3 and Playwright 1.63.0. All 14 tests passed.

| Check | Observation |
| --- | --- |
| Production intake and user-visible behavior | A full shelf refused intake. Chromium accepted two copies of one title, refreshed and found both inventory numbers. The registry exposed only intake and shelf viewing. |
| Domain and contention | The production shelf rule accepted the last space and refused a full shelf in isolation. PostgreSQL identified the second intake waiting for the first session; 201 and 409 followed, with a single additional copy. |
| Failure after insert | The real adapter rolled back. The identical fresh-read assertion detected an escaped insert on a second connection and an early commit on the same connection in separate negative controls. |
| Staged refusal and repository lifetime | A callback inserted before returning refusal. The Unit of Work rolled back, rejected a subsequent write through the retained repository, and the independent reader found an empty shelf. |
| Commit acknowledgement | Holding acknowledgement kept the HTTP response pending. Acknowledging produced 201. Losing acknowledgement after a real commit produced a technical failure, one committed row, no replay and disposal of the uncertain connection. Chromium reread the selected destination after the error, including when that shelf was already open. |

The accepted Phase 4 checker evaluated the Harness PR. Installed greenfield provenance checks and activation of the shared catalog remain separately tracked. The subsequent dependency audit reopened application acceptance. Re-evaluate the revised application against tasks 1.3 and 1.5 before transfer.

**Independent implementation verdict: ready for maintainer acceptance at 2a3a8c9.** The reviewer traced the command and its ports on the approved design, reproduced all 14 tests from a clean Git archive, verified the technical response schema and exercised the lock and acknowledgement controls. A retained repository rejected writes while commit acknowledgement was pending. After an uncertain commit a pool limited to one connection supplied a different PostgreSQL backend PID, and the original write was visible exactly once.

At the first implementation revision the reviewer found a stale React shelf after uncertain intake and an undocumented 500 response. The final revision declares `SERVICE_UNAVAILABLE` in the registered contract, regenerates the client and refreshes the selected shelf automatically. The reviewer observed a new GET and the actual copy ID when intake targeted a different shelf and again when that shelf was already open. [Library CI](https://github.com/alta7700/architecture-harness/actions/runs/46891511056/job/143496565490) · [Accepted-base project conformance](https://github.com/alta7700/architecture-harness/actions/runs/46891511066/job/143496565835)

## Reference checkpoint with shared transactions and owner directories

The maintainer approved the [reference design at fe37c27](https://github.com/alta7700/architecture-harness/blob/fe37c273324286e1e2f5ad1c3473532088262d67/openspec/changes/deliver-greenfield-library-profile/design.md#reference-application-dependencies-and-public-reads). This checkpoint covers tasks 1.3 and 1.5 through independent implementation review. Acceptance of the baseline is a separate maintainer decision before transfer.

| Input | Revision or evidence |
| --- | --- |
| Application source in Harness | [3016ddd](https://github.com/alta7700/architecture-harness/commit/3016ddd64d4915b80e791091a0fa838e5aa5fc8a) |
| Separate library history, branch `directories-baseline` | `8c461cac2957d112b0867e2c29bf91f914e310f4`, parent `21880cbf96cb78d38bc6a1f3da2b2535808cf6bf` |
| Library tree in both histories | `58fee3545b1c512c9bc9fdc8f68a22ee16562649` |

```sh
(cd examples/library-history && shasum -a 256 -c library.bundle.sha256)
git clone --branch directories-baseline examples/library-history/library.bundle /tmp/library-reference
git -C /tmp/library-reference rev-parse HEAD 'HEAD^{tree}' 'HEAD^'
```

From that clone, follow the [library instructions](../../../../examples/library/README.md#verify-the-baseline). Using Node 24.18.0, PostgreSQL 18.3 and Playwright 1.63.0, `npm ci`, repeated setup, contract freshness, the production build and all 23 tests passed. The working desk exposes intake, shelf contents, book descriptions and shelf summaries. The proposed move endpoint still returns 404.

| Claim | Observation |
| --- | --- |
| Transaction lifecycle belongs to server-local infrastructure | On one shared runner, a disposable Catalog repository committed and rolled back inserts. TypeScript rejected access to Storage's writer in the Catalog callback. Storage's PostgreSQL tests retained serialization, rollback, scope expiration and lost-acknowledgement controls. |
| Ownership and physical dependency | Catalog supplied the lookup used by Storage and the list read by HTTP from one constructed instance. PostgreSQL refused deletion of a referenced book with SQLSTATE `23503`. Both the copy and the book survived. |
| Presentation reads from the owners | Updating a title, author and shelf name in PostgreSQL immediately before reload changed the options, card, menu and heading in the same built Chromium client. Directory failures allowed retry, and empty books and shelves had distinct UI behavior. |
| Repeat intake after an uncertain result | While a reread was paused or failed, selecting the destination again kept submit disabled, including after switching away and back. The request count stayed at one until a fresh successful read and another deliberate submit. |
| Public contract | The independent served-route inventory and four failure responses matched the published schema. Removing a route or 500 guarantee tripped its control. A Node module-resolution hook rejected a direct import of `pg`; with that hook active and the database URL unreachable, contract freshness still passed. |
| Scope of local enforcement | The [source inventory and negative controls](https://github.com/alta7700/architecture-harness/blob/3016ddd64d4915b80e791091a0fa838e5aa5fc8a/examples/library/test/dependencies.test.ts) exercised runtime and type-only imports across both applications and the administrative tools. A broken capacity check kept identical imports and failed the domain assertion. The [dependency map](../../../../examples/library/README.md#dependency-map-and-checkpoint-controls) records the SQL FK and checkpoint coverage. Installation of the greenfield checker is a later Phase 5 task. |

The adopted Harness checker at `ae3e46f` evaluated `7073264 → 3016ddd` with exit 0 and three previously reviewed complexity warnings in Harness core, driver and profile. Hosted CI passed the [library suite](https://github.com/alta7700/architecture-harness/actions/runs/46902058198/job/143534053598) and [accepted-base project conformance](https://github.com/alta7700/architecture-harness/actions/runs/46902058093/job/143534052906). The architecture workflow also surfaced the ordinary failing exits for the deliberate violation and missing-evidence fixtures.

### Independent implementation review of the reference checkpoint

**Ready for maintainer acceptance at [3016ddd](https://github.com/alta7700/architecture-harness/commit/3016ddd64d4915b80e791091a0fa838e5aa5fc8a).** The reviewer examined the diff against the approved design and reproduced all 23 tests from a clean Git archive with a separate PostgreSQL database and Chromium. TypeScript, the Vite build, contract freshness with driver loading prohibited, and strict OpenSpec validation (6/6) passed.

The reviewer found one blocking defect in the [first candidate](https://github.com/alta7700/architecture-harness/commit/3cdabdc700ce51186ceb518d9863a108fb995ab2). Reloading after PostgreSQL had committed but before the POST response arrived lost the destination marker. A second POST persisted another copy while the first contents read was still pending. The fix persists the destination before sending POST and ties each reconciliation to the attempt observed when its GET started.

On the final revision a delayed acknowledgement, tab reload, delayed GET, failed GET and forced form submission left exactly one POST and one physical copy. A successful reread followed by an intentional new intake produced the second copy. In a separate browser control, failure to persist the marker produced a visible error and zero POSTs. A documented business refusal cleared the marker. The reviewer closed the finding and reported no further material findings. The maintainer requested the module layout and testing amendment before acceptance of this revision. It is the comparison point for the checkpoint below.

## Module layout and testing checkpoint

The maintainer approved [design ffa27f7](https://github.com/alta7700/architecture-harness/blob/ffa27f77aee0f953410131b2c910c0adc8810ea8/openspec/changes/deliver-greenfield-library-profile/design.md#module-layout-reusable-unit-of-work-and-test-infrastructure). The [implementation diff](https://github.com/alta7700/architecture-harness/compare/01822c0421b1bb7f2d575b46f8caea7661f7f388...915f787aa4b5ce24d60092a00729646b6c8afe0c) covers the library. Each owner registers its HTTP routes, the process assembles their public entries, and Storage binds its repository and outcome rule through the reusable PostgreSQL Unit of Work. The comparison and new application trees have byte-identical OpenAPI and generated React types.

| Artifact | Revision |
| --- | --- |
| Source in the Harness PR | [915f787](https://github.com/alta7700/architecture-harness/tree/915f787aa4b5ce24d60092a00729646b6c8afe0c/examples/library) |
| Standalone library, branch `baseline` | `bdea48a79fd2dfe83bf2829f6df7c7b6e3db932d` |
| Standalone parent, branch `directories-baseline` | `8c461cac2957d112b0867e2c29bf91f914e310f4` |
| Identical source tree in both histories | `f74799c58acf267490ae24a80119fa13428a6487` |

```sh
(cd examples/library-history && shasum -a 256 -c library.bundle.sha256)
git clone --branch baseline examples/library-history/library.bundle /tmp/library-layout
git -C /tmp/library-layout rev-parse HEAD 'HEAD^{tree}' 'HEAD^'
git -C /tmp/library-layout diff --stat HEAD^ HEAD
git -C /tmp/library-layout diff --exit-code HEAD^ HEAD -- contracts/openapi.json apps/web/src/api.generated.ts
```

The [library guide](../../../../examples/library/README.md#verify-the-baseline) identifies test prerequisites, commands and fixture cleanup. The [regression map](../../../../examples/library/test/README.md) traces all 23 comparison cases. Each focused command ran independently and the full `npm test` entry passed from a clean clone of the retained Git bundle with Node 24.18.0, PostgreSQL 18.3 and Playwright 1.63.0. Installation from the lock file, migration replay, contract freshness, TypeScript and the Vite build also passed.

| Focused npm command | Passing cases | Observation |
| --- | ---: | --- |
| `test:domain` | 1 | Boundary capacity decisions without IO. |
| `test:application` | 4 | Unknown title skips the UoW, absent/full shelves perform zero inserts, success returns the ID supplied by the callback repository. |
| `test:postgres` | 11 | Two owners use one UoW factory and runner. A retained repository rejects writes before the completion decision and during rollback. No late SQL reaches the connection. Completion-rule failure discards staged work and a subsequent transaction succeeds. |
| `test:http` | 4 | Four public routes map outcomes and validate inputs. Generation succeeds with driver resolution blocked and an unreachable database URL. |
| `test:e2e` | 7 | Chromium exercises the built client on PostgreSQL, including persisted copies, changed owner directories and reload with ambiguous commit. |
| `test:architecture` | 3 | Source/emitted inventory covers the reorganized tree. A private route import from app and a presentation import from the domain both fail. |

The adopted checker at `ae3e46f` evaluated `7073264 → 915f787` with exit 0 and three previously reviewed complexity warnings in Harness core, driver and profile. Installed greenfield conformance and transfer have separate approval checkpoints.

### Independent implementation review of the reorganized library

**Ready for maintainer acceptance at [915f787](https://github.com/alta7700/architecture-harness/commit/915f787aa4b5ce24d60092a00729646b6c8afe0c).** The reviewer verified each suite separately, the full 30-case run, the comparison tree in the bundle and the mapping of all 23 original cases. They traced owner-local HTTP registration and confirmed a byte-identical contract. In addition to the repository expiry and completion-rule controls, a separate probe established rollback, revocation and subsequent success when the repository constructor throws.

The first candidate lost an outer timeout when its browser recovery case moved to a separate file. A missing commit or missing post-reload GET could leave the test waiting indefinitely. The final implementation bounds both observations and releases barriers through normal cleanup. In independent Chromium runs, an early technical response before commit and a suppressed reload GET each produced exit 1 in approximately eleven seconds, with a specific diagnostic and zero cancelled tests. Fresh database reads found zero residual fixture shelves or copies for those runs. All 30 cases passed on the conforming application. The reviewer closed the finding and reported no further material findings.

The reviewer independently verified the bundle checksum and the identical standalone and Harness trees. The [Linux library job](https://github.com/alta7700/architecture-harness/actions/runs/46923154291/job/143610254243) passed all six groups at 915f787. [Accepted-base project conformance](https://github.com/alta7700/architecture-harness/actions/runs/46923154257/job/143610255196), package validation and the clean fixture passed. The separate deliberate violation and missing-evidence fixtures returned their expected failing exits. Maintainer acceptance of standalone library `bdea48a79fd2dfe83bf2829f6df7c7b6e3db932d` is pending.

## Versioned migrations and code quality checkpoint

The maintainer approved [design 75b307c](https://github.com/alta7700/architecture-harness/blob/75b307c55c48d73109cfedc396fc13ff1cad43c3/openspec/changes/deliver-greenfield-library-profile/design.md#versioned-migrations-and-code-quality-tools). The [implementation diff](https://github.com/alta7700/architecture-harness/compare/35d3ae2347a6c6fb728cee6ef18e2a2eb90de2ee...584de582f4a6c89255c492a09332c0d0a1b00b8f) includes the migration binding verifier and its fixtures. The [standalone application files](https://github.com/alta7700/architecture-harness/tree/584de582f4a6c89255c492a09332c0d0a1b00b8f/examples/library) contain the backend, React desk, migration entry point, tests and deployment guide.

| Artifact | Revision |
| --- | --- |
| Harness source and profile | `584de582f4a6c89255c492a09332c0d0a1b00b8f` |
| Standalone library, branch `baseline` | `a617fd9b920a1b71bd33f2aeed3773142e9bf390` |
| Comparison parent, branch `layout-baseline` | `bdea48a79fd2dfe83bf2829f6df7c7b6e3db932d` |
| Library tree in both repositories | `e42da36dd1a5ea2cdebf544a13d4085ecbcd3ec4` |
| Bundle SHA-256 | `a97f58f2f7ebe8a1461b0889f95f166992ef3d5abe246234025c5a86b62e1783` |

From the Harness root, verify and clone the checkpoint, then follow the [library commands](../../../../examples/library/README.md#verify-the-baseline). The production bundle includes only migration 001. The upgrade controls add 002 in temporary release copies.

```sh
(cd examples/library-history && shasum -a 256 -c library.bundle.sha256)
git clone --branch baseline examples/library-history/library.bundle /tmp/library-migrations
git -C /tmp/library-migrations rev-parse HEAD 'HEAD^{tree}' 'HEAD^'
git -C /tmp/library-migrations diff --stat HEAD^ HEAD
```

A clean standalone clone passed lock installation, both Biome 2.6.9 checks, OpenAPI freshness, TypeScript, Vite, `npm run db:migrate` with node-pg-migrate 9.0.0, and all 40 library cases under Node 24.18.0 and PostgreSQL 18.3. The focused suites reported domain 1, application 4, PostgreSQL 11, HTTP 4, React 7, architecture 3 and release tooling 10. The historical SQL, OpenAPI document and generated React types match the comparison tree byte for byte.

| Check | Observation |
| --- | --- |
| Fresh install and populated upgrade | Concurrent initial commands converged on one baseline. The actual comparison application accepted a copy through its HTTP API. The new release applied a test-only 002 to that database. Public reads returned the edited title, edited shelf name, same copy ID and same placement through upgrade and replay. |
| Failure and retry | A missing FK, extra unique index or mismatched digest blocked adoption. Changing the digest or packaged 001 after registration blocked pending 002. Failed transactional 002 left its table and history entry absent. A corrected file succeeded. |
| Source quality | A formatted debugger statement failed lint alone. A lint-clean formatting change failed the format check alone. Both commands preserved source bytes. Explicit formatting fixed the latter case. |
| Profile migration bindings | 13 cases passed from a clean Harness archive. PostgreSQL and SQLite were observed independently. An unused source, unused migrator, history-only effect or wrong database failed. In a three-version SQLite chain only the migration that actually introduced the table could claim it. |

The adopted Harness checker returned 0 for `7073264 → 584de58` with its three existing complexity warnings. OpenSpec 2.2.0 strict validation passed all six workspace items. This checkpoint presents the library for acceptance. The remaining project onboarding decisions and the shelf transfer change each have their own approval.

### Independent implementation review

The independent reviewer cleared [584de58](https://github.com/alta7700/architecture-harness/commit/584de582f4a6c89255c492a09332c0d0a1b00b8f) for maintainer acceptance. On the first candidate they reproduced a version 1 database with a valid digest and its original foreign keys, plus a unique index on the book ID in Storage's copies table. Adoption allowed the next migration, then a second physical copy of that book failed with HTTP 500. The corrected adoption check rejects this database before recording either version.

The reviewer also demonstrated that an unused file, the migrator's own history table, or an application table created by the following migration could satisfy an earlier probe. The final implementation observes the pinned entry being loaded and the actual file being exercised. It isolates the declared version between two independent reads, then verifies the full release. The reviewer independently placed the observed table in each of three real PostgreSQL releases with a binding to 002. They obtained exits 2, 0 and 2 when 001, 002 and 003 created the table respectively. The original two-file SQLite counterexample now exits 2.

Independent reproduction from a clean Git archive passed all 40 library tests, 13 profile cases, lint, formatting, build, contract freshness and strict OpenSpec validation (6/6). The reviewer verified the bundle checksum, parent commit and the identical standalone and Harness library trees.

The [Linux library job](https://github.com/alta7700/architecture-harness/actions/runs/46948400965/job/143702840212) passed on `7a2cfff9e481a9a21f93a3983aa966897890e878`. That commit adds the independent review record to the exact reviewed code at `584de58`. The library, bundle, profile and workflow trees are identical. Its log records all 40 library tests and 13 profile cases, both read-only Biome checks, build, migration and contract freshness. [Accepted-base conformance](https://github.com/alta7700/architecture-harness/actions/runs/46948401212/job/143702840798), package validation and the clean fixture passed. The [deliberate violation](https://github.com/alta7700/architecture-harness/actions/runs/46948401212/job/143704064626) and [incomplete fixture](https://github.com/alta7700/architecture-harness/actions/runs/46948401212/job/143704064536) returned their designed raw exits 1 and 2. These two fixture jobs account for the overall red architecture workflow.
