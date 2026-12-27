## MODIFIED Requirements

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

#### Scenario: An unknown page returns plain text

- **WHEN** a project declares a plain-text 404 without a heading for its unknown page
- **THEN** the browser SHALL verify the main document at the exact address, the 404 status and the text/plain media type, and expose only a typed observation. Wrong status or media type is a violation, and an unavailable response is incomplete.

#### Scenario: An unknown page returns HTML

- **WHEN** a project declares an HTML unknown page
- **THEN** the existing status, HTML type and unique visible heading SHALL all be checked. Omitting that heading from the HTML contract or specifying a heading on the plain-text contract SHALL invalidate the settings.

#### Scenario: A session guard precedes the finite route tree

- **WHEN** a reachable component returns a presentation-only sign-in screen early and its terminal render contains the one approved finite route inventory, including literal pages with fragment elements, local JSX values and presentational lists
- **THEN** the compiler SHALL verify that inventory through the mounted root, and the browser SHALL verify the sign-in flow, destinations and page identities independently.

#### Scenario: The guarded component supplies the sign-in screen

- **WHEN** the server delivers the built React entry at a cold deep link and the mounted component owns the sign-in screen
- **THEN** the browser SHALL observe the bound heading and form in the early branch and, after sign-in, the terminal page at the original address. Changing only the sign-in heading SHALL fail the signed-out observation. Existing server-rendered sign-in screens remain supported.

#### Scenario: A render branch prevents establishing a single active inventory

- **WHEN** a competing branch, lazy component, unknown renderer or dynamically built route prevents proof of a single reachable inventory
- **THEN** coverage SHALL remain incomplete and retain independently established violations. A complete inventory with an extra or missing literal page SHALL be a violation. An unused router SHALL supply no evidence for the mounted app.
