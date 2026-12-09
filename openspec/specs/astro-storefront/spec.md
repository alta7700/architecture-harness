# astro-storefront Specification

## Purpose

Give an adopting project a public, indexable Astro storefront whose pages and interactive components use a reproducible client for its owned HTTP API.

## Requirements

### Requirement: Adopt a storefront from identified project inputs

The greenfield profile SHALL support a Hono backend with one Astro storefront as its sole frontend or alongside one existing React application. It SHALL identify the real workspaces, routes, callers, contract pipeline and tools from the selected project revision and apply the reviewed bindings to the installed checks.

#### Scenario: An Astro frontend has no React entry

- **WHEN** a project contains a registered Hono server, a locked Astro workspace with real pages, and a reviewed settings adoption
- **THEN** the installed profile can verify it without a separate React application. An island inside Astro counts as part of the storefront. An ambiguous site root, missing page evidence or unadopted configuration yields incomplete verification.

#### Scenario: An apparently static site has incomplete coverage

- **WHEN** a prerendered catalog also contains an on-demand product route, an unexpected public route, an omitted expected slug or an unaccounted compiler source
- **THEN** the static profile identifies the route or input and blocks. A valid bracketed product-route file and its binary hero asset survive isolated materialization. The dependency check blocks an import of backend internals from that template. Unsupported project-wide or per-route server rendering yields incomplete coverage (exit 2). With complete evidence a missing required static page is a known violation.

#### Scenario: A project also has an independently built React app

- **WHEN** both frontends consume the same backend
- **THEN** the report identifies both actual callers. Each uses its adopted generator and checks. The legacy library with its original settings and producer pins retains its passing and failing controls.

#### Scenario: The frontend changes while the backend still writes

- **WHEN** the installed profile checks the reference with its original PostgreSQL-backed Storage commands under either frontend layout
- **THEN** the real migrations, ownership and UoW probes still execute. A proven foreign write or transaction escape blocks with exit 1 and an unresolved owner blocks with exit 2.

### Requirement: Generate and verify a callable storefront SDK

The project SHALL commit its code-derived OpenAPI and complete Hey API Fetch SDK. CI SHALL regenerate both from the same authoritative registrations using adopted inputs, compare all generated files, compile the actual storefront callers against fresh output and verify the accepted public guarantees.

#### Scenario: Regeneration detects the full change

- **WHEN** separate candidates keep a stale schema, edit one SDK file, omit a generated export file or retain an obsolete generated file
- **THEN** each check blocks and names the differing path. Two clean runs at the same revision produce identical path sets and bytes. Generated output outside the checkout cannot change the comparison.

#### Scenario: Fresh output exposes a broken caller

- **WHEN** a field used by a real Astro page or interactive component is renamed and all generated files are updated
- **THEN** the corresponding caller check fails against the fresh output and identifies its source. Removing an unused but guaranteed response still fails the independent contract comparison.

#### Scenario: A caller bypasses its generated operation

- **WHEN** a storefront entry switches from its generated operation to a handwritten request to the same owned API, with identical response text
- **THEN** the caller evidence blocks the substitution. Missing evidence for the actual caller or an unsupported dynamic dispatch yields incomplete verification.

### Requirement: Serve and operate the public catalog

The reference storefront SHALL serve indexable catalog and product HTML from a reproducible edition of public data. It SHALL use generated operations for build-time reads and browser interaction, publish only public configuration to the browser and distinguish missing content from upstream failure.

#### Scenario: Read the public site before JavaScript

- **WHEN** a clean production build is served with JavaScript disabled
- **THEN** the catalog and a linked product respond 200. Their initial HTML contains the seeded product name, a meaningful heading, a page-specific title and description and a single canonical on the configured production origin. The catalog hero is discoverable in HTML with reserved dimensions and eager loading. Independently enumerated fixture slugs agree with the static product files, catalog links and indexable product URLs in the sitemap. An unknown product URL serves a 404 response.

#### Scenario: Filter the catalog and recover a failed read

- **WHEN** a visitor selects a category, the running API first returns a controlled service failure and the visitor retries after recovery
- **THEN** the browser requests the selected category through the generated client, displays the failure distinctly from an empty category, then shows the seeded matches. The browser requests and the published site files contain no synthetic server-only credential.

#### Scenario: Publish the intended edition

- **WHEN** the approved catalog edition cannot be read at build time or its identity disagrees with the release input
- **THEN** the build fails before it produces an eligible release. The reference API distinguishes a missing product (404), a retired edition (410) and a service failure (503). Dropping an approved status fails contract verification. A valid artifact carries its edition and can be served on dev and prod with the same digest. The preview environment discourages indexing and prod permits the approved routes.

#### Scenario: An open page survives a catalog update

- **WHEN** edition A is open and the service publishes edition B with different results for the same category
- **THEN** the old tab requests A and the new tab requests B through the same HTTP cache and sees its own records. After A becomes unavailable and its cached response expires, the old tab shows an edition failure. It never silently substitutes B or treats an unavailable edition as an empty category.

### Requirement: Select and report storefront verification in CI

Local and hosted CI SHALL select storefront checks using the adopted Nx graph over the actual Git revisions. The report SHALL distinguish the application task results, independent Harness contract verdict and measured first-screen evidence. Missing required verification SHALL block the revision.

#### Scenario: Select a visual edit and a contract edit

- **WHEN** the inputs change only the catalog stylesheet, or in a separate run change a backend response
- **THEN** the stylesheet selects storefront build and page checks and skips application SDK regeneration and unrelated database suites. The contract edit selects regeneration and affected real consumer checks for every bound frontend. An offline installed Harness verdict and a disposable application report must match the candidate revisions. The public-page evidence identifies the served artifact digest.

#### Scenario: Selection or first-screen evidence is incomplete

- **WHEN** scope is uncertain, an expected check is unavailable, or a candidate narrows the adopted inputs
- **THEN** uncertain scope selects the full inventory. Missing evidence or unapproved policy edits block. The report shows the measured client JavaScript and first-screen resource observations. Timing variation alone has no hard threshold until the maintainer adopts one.
