# Proposal

## Why

Phase 3 defines what a reviewer should receive when a build passes, finds a violation or lacks evidence. The first runnable milestone must produce that report from two real Git revisions and detect violations in the Harness's own TypeScript source. [Accepted architecture](https://github.com/alta7700/architecture-harness/tree/af9a76e10b17be0b072a89bd8a1e9dc17450671b/docs/architecture)

## What Changes

- Build an installable TypeScript CLI with a direct `check` command, versioned JSON on stdout and the accepted exit codes. Run the same package and arguments locally and in CI.
- Implement public-entry and layer checks, context cycles, distinct-context coupling and per-module maximum function complexity. Exercise approved hard limits and warnings on synthetic bindings.
- Apply the first TypeScript profile's business-module boundary in the graph fixture. Only fully erased imports of public types may cross directly between business modules in an allowed direction. Consumer-specific bootstrap files inject commands and queries through plain TypeScript factories.
- Exercise the Orders and Warehouse public contracts in separate fixture tests. Report their behavioral assertions separately from the CLI's import-graph verdict.
- Compare adapter coverage against an independently derived inventory. Keep confirmed findings visible when another check is missing, stale or partial.
- Provide clean and failing Git fixtures, a CI run, and a self-check on the actual product sources. Keep a reproducible installation from a local npm package tarball.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `architecture-verification` gains an executable CLI contract for the graph and budget slice and observable behavior for TypeScript dependencies and measurements. The complete greenfield profile still requires write-ownership and public-contract evidence.

## Impact

This is the first product code, package lock and CI workflow in the repository. OpenSpec integration gates, full greenfield onboarding and persistence analysis belong to Phase 5. Public npm release and changes to repository merge protection are separate operations.

The maintainer selected the source graph for cycle detection and distinct-context coupling, then tightened direct imports between business modules. A public operation that an earlier example imported directly now enters through the consumer's injected dependency. The [design](design.md) records the reasons and alternatives. The [acceptance scenarios](specs/architecture-verification/spec.md) and [tasks](tasks.md) define the Phase 4 implementation submitted for approval.
