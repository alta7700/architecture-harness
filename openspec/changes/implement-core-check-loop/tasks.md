# Tasks

The first TypeScript profile now restricts cross-business imports to fully erased public types and uses application bootstrap for runtime wiring. Submit this revised design and its acceptance scenarios for independent review and explicit maintainer approval before Apply.

## 1. Run the package on committed inputs

- [x] 1.1 Build the TypeScript npm package and direct check command. Install the packed tarball in a fresh consumer directory. Exercise explicit revisions, a different working directory, an uncommitted edit, invalid inputs and separate stdout/stderr.
- [x] 1.2 Implement policy and tool input resolution for the graph/budget slice. Exercise first-base absence, an approved scoped delta, an unapproved relaxation with green old checks, an expired exception and a project requiring an unavailable capability. Retain the accepted scope and report incomplete evidence where applicable.

## 2. Produce independently verifiable evidence

- [x] 2.1 Derive the expected source inventory from the candidate and approved roots. Integrate the pinned graph tool. Exercise permitted erased public-type imports, a forbidden direct public operation in an acyclic graph, an erased type query on that value export, inward direction, a private import, an aggregate-only context cycle, a type re-export, erased and retained empty imports under both verbatim emit settings, resolved and unresolved aliases, a newly uncovered file and a computed target omitted by the reporter.
- [x] 2.2 Implement the two bound budget metrics and record their definitions, witnesses and units. Test a purely type-only target, a mixed type/value target counted once, equality, warnings, an approved hard limit and maximum function complexity. Verify that reciprocal fully erased type imports block. Multiple types from one target contribute one. Adding a direct value import from the same business target still contributes one and independently blocks the graph.
- [x] 2.3 Emit the version 1 JSON report and implement exits 0/1/2. Test complete clean and warning cases, native exit zero with a mandatory finding, missing/malformed/stale results, partial coverage and a simultaneous proven violation. Match each required result and input digest and preserve retrievable diagnostics.
- [x] 2.4 Add the Orders/Warehouse reference fixture with public factories, consumer-owned dependency signatures, one shared instance per module, two consumer assembly files and a common entry that registers handlers. Exercise both wired use cases and the clean graph. Assert one creation per module and that a successful registered checkout updates the shared Warehouse. Run three isolated graph violations (business to bootstrap, bootstrap to private code, consumer assembly to another consumer assembly), plus the private-factory variant from the common entry. Separately test Orders' arguments and refusal with a substitute reserve function, Warehouse's stock and reservation count on refusal, and the graph-clean dropped-item mutation.

## 3. Prove the loop in CI and on the Harness

- [x] 3.1 Add the local reproduction instructions and hosted CI path. Record retrievable or reproducible base/head IDs, package digest, hosted run and artifact link. Compare normalized output on the same base and candidate. Exercise ordinary clean, violating and incomplete controls, record which job failed and retain the failing report.
- [x] 3.2 Check the actual Harness source layout, exercise a forbidden dependency in an isolated copy and identify the effective bindings and revision IDs. Keep the candidate-package job distinct from accepted-base project conformance. Show the real Phase 3 target has no trusted checker, the bootstrap preflight returns 2, and the conformance job uses the PR event base/head, approved runner and actual process exit after adoption. Present the initial real bindings and pins for independent review and maintainer adoption before claiming successful project conformance.
- [x] 3.3 Obtain independent implementation review against the precise approved design, real diff, reports and CI runs. Record the product's demonstrated coverage and remaining limitations and present the reviewed revision to the maintainer for acceptance.

After acceptance, sync the first-profile architecture and decision records, including the earlier public-import control and its expected verdict. Archive the change, then verify the canonical specifications and evidence links.
