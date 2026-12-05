## MODIFIED Requirements

### Requirement: Verify public contracts and actual consumers

The profile SHALL derive versioned OpenAPI and each adopted frontend’s client artifacts from backend operation definitions. It SHALL verify registered-operation coverage, artifact freshness, compatibility with accepted guarantees and the real callers of each adopted frontend compiled against fresh output. Public behavior tests SHALL exercise success and refusal against the running application.

#### Scenario: Generated files hide a renamed field

- **WHEN** a candidate renames a guaranteed shelf response field used by the React screen and retains the old schema and types
- **THEN** regeneration exposes stale outputs, compatibility reports the affected operation and the unchanged caller fails against the fresh types. A break in an unused guaranteed field still fails compatibility.

#### Scenario: Missing coverage and a graph-clean behavior defect

- **WHEN** a registered route is missing from contract evidence, or a separately tested mutation removes the copy from its original shelf before returning a refusal
- **THEN** missing route evidence yields exit 2. The mutation can pass static architecture and contract checks, but the public refusal test observes the wrong state and holds conformance.

#### Scenario: A mounted route escapes contract generation

- **WHEN** a route under a known mounted prefix is omitted from the generated inventory, or the mount path cannot be statically determined
- **THEN** the checker identifies the affected route or unresolved registration site and exits 2 even when the remaining routes generate and the React caller compiles.

#### Scenario: The move route loses its refusal contract

- **WHEN** the implemented transfer route keeps its success response but drops the agreed 409 response or widens its guaranteed refusal code
- **THEN** complete evidence of the broken obligation yields exit 1. An unresolved schema reference or missing required comparison yields exit 2 and identifies the unmet evidence.

#### Scenario: An adopted storefront shares a backend contract

- **WHEN** a project binds an Astro storefront, with or without a separate React frontend
- **THEN** the installed checker verifies the full storefront SDK and actual page and browser callers. In a mixed project it also verifies the real React caller against its fresh output. Failure or incomplete coverage in either frontend blocks the combined verdict.
