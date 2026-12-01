# ADR 0003 · Adopt the Phase 4 checker and first-profile import rules

Accepted by the maintainer on 2026-12-01. The [product revision](https://github.com/alta7700/architecture-harness/commit/ae3e46f4549c3932143e165cf8f6b91f08b34aa9) is the source of the trusted runner, tool pins and Harness project binding. The [decision-only commit](https://github.com/alta7700/architecture-harness/commit/06fc0edb89bb31197e752726fdf7e348fa66797a) adopts that revision after independent review. The [acceptance record](../../openspec/changes/archive/2026-12-01-implement-core-check-loop/verification.md) identifies the design, reviewed package, CI results and warning dispositions.

## Crossing a business-module boundary

The Phase 3 control accepted a direct operation import when the dependency direction and public entry were approved. This coupled the consumer to the provider's runtime implementation. It also left a gap in verification: both a public interface import and an import used only for the type of a foreign operation can disappear from JavaScript.

For the first TypeScript business profile, a cross-module source import must follow an approved direction, resolve through the provider's public entry and name public types that disappear completely from the emitted module. A direct operation import fails DEP-01 even in an acyclic graph. An erased query naming the operation also fails. Erased public-type edges count towards distinct-context coupling and can form a blocking context cycle.

Each consumer declares the operation signature it needs. Its plain TypeScript factory receives the function through an explicit parameter. A bootstrap file for each consumer binds that parameter to the provider's public operation. The application entry creates each module once and registers the assembled handlers. Opposite calls in separate business scenarios can use these injected functions with an acyclic import graph. The public behavior tests check arguments, refusal and shared state. [Orders/Warehouse fixture](../../test/fixtures/shop)

## Consequences for the Harness

The Harness has component bindings for Driver, Profile and Core. Its six budgets retain warning severity. The three complexity warnings observed at adoption have individual reviewer dispositions. A change to a threshold, severity or approved dependency requires a scoped decision. The first accepted policy covers the graph and budgets. The greenfield profile adds write ownership, public contracts and lifecycle checks in Phase 5. [Harness binding](../../.architecture/project.json) · [Checker guide](../architecture/core-check.md)
