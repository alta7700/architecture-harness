## ADDED Requirements

### Requirement: Preserve storefront evidence through archive

The installed driver SHALL preserve every compiler configuration and ordered file list alongside native dependency diagnostics during portable evidence creation and replay. It SHALL retain the existing host and disposable database normalization and fail closed on invalid entries.

#### Scenario: Both storefront layouts complete the lifecycle

- **WHEN** a synthetic approved change is checked with a backend and Astro, with or without React
- **THEN** its portable report survives acceptance readiness, model sync, archive and replay of the relocated change without changing the source report

#### Scenario: A rehashed receipt has different compiler evidence

- **WHEN** a stored inventory or config differs from the fresh observation even though its recorded digest agrees
- **THEN** comparison blocks acceptance with exit 1 when all checks are complete

#### Scenario: Invalid native evidence

- **WHEN** an entry is ambiguous, has an invalid path or type, or has malformed diagnostic JSON
- **THEN** conversion identifies the entry and fails, and lifecycle replay reports incomplete evidence with exit 2

#### Scenario: Other diagnostics remain comparable

- **WHEN** only the host OS and disposable database name differ between otherwise equal reports
- **THEN** the portable reports compare equal, repeated conversion is stable and all other diagnostics remain intact
