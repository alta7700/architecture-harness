## ADDED Requirements

### Requirement: Verify an adopted React admin route inventory

For a project that adopts React admin routing, the verifier SHALL resolve the approved workspace dependency and mounted router, match the approved page inventory, and require revision-bound browser observations from the served application.

#### Scenario: An operator follows two staff pages

- **WHEN** a mounted router and served application match the accepted prefix, index, pages and links
- **THEN** direct entry, reload, authenticated navigation, active links, Back and Forward pass on the approved routes.

#### Scenario: The declared and observed routes disagree

- **WHEN** the verified implementation serves the wrong page, declares duplicate routes, loses reload, misroutes history, or returns shell HTML for a missing asset contrary to the approved behavior
- **THEN** a complete observation of the contradiction blocks verification.

#### Scenario: Evidence is missing or belongs to another event

- **WHEN** a page lacks a verifiable mounted declaration or its browser evidence is absent or bound to another revision or build
- **THEN** verification reports incomplete coverage and retains any independently established violation.

#### Scenario: An existing workspace has no routing contract

- **WHEN** the accepted policy does not select this routing capability
- **THEN** its existing verification requirements continue to apply.

#### Scenario: An admin artifact is missing or stale in a mixed project

- **WHEN** the public site is verified but the selected admin target, its transferred React artifact or its matching navigation receipt is missing or stale
- **THEN** the join reports incomplete admin verification even if the Astro build passed, and the same admin proof is required for a standalone React project.

#### Scenario: A route fails while another observation is missing

- **WHEN** a complete browser trial proves a contradiction and a separate trial or artifact lacks coverage
- **THEN** the reports preserve both diagnoses, return incomplete status, and expose only bound identifiers and typed reasons in the diagnostics.
