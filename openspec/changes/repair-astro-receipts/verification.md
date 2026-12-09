# Local release qualification

9 December 2026 · Kit `db40e2ba76ec495d82f045fb55777929bb33d4a6` · Producer `75b4867551e5727e25f4a28e24689c24993922dd`

The 0.2.0 release failed on both synthetic storefront layouts when parsing a missing stdout. The previous backend and React format passed. The [repair](design.md) keeps the existing comparison and preserves diagnostic output alongside the Astro inventory.

## Installed distribution

Using Node 24.18.0, npm 11.16.0 and OpenSpec 2.2.0, run the [storefront instructions](../../../profiles/greenfield/astro/README.md) with a fresh checker and separate disposable PostgreSQL 18 databases. The two archives created by `pack-astro` matched both independent `install-astro` runs, including an offline rebuild of the kit from a clean Git clone. All digests match the [release manifest](../../../profiles/greenfield/astro/release.json). The only executable file that changed in the packages is `dist/driver/lifecycle.js`. No dependency or analyzer changed.

## Synthetic catalog runs

| Layout | Baseline, Apply, check, readiness, archive and replay | Rehashed list and config changes | Invalid path | Nx and served tree |
| --- | --- | --- | --- | --- |
| [API and Astro](evidence/astro.json) | All 0 | 1 and 1 | 2 | 4 tasks, join 0 |
| [API, React and Astro](evidence/mixed.json) | All 0 | 1 and 1 | 2 | 4 tasks, join 0 |

Each history stores the actual portable report, binds a synthetic review to its digest and implementation, records acceptance and synchronizes a model before native relocation. The canonical catalog passed strict validation. The controls recompute the receipt hash so a valid inventory mismatch must reach the inner comparison. Both Chromium runs served the same CSS revision content, SHA-256 `9bf967d84310d5ab45fb6bc8168084a648608831b39a5ace6d1265507c08d8f5`. The two histories use different Git commits.

An early fixture had an insufficiently descriptive Purpose. The final history includes a concrete purpose before synthetic approval. A delayed worker on the last Astro-only adverse case prompted an isolated retry and then a complete replay. All nine raw reports from that complete replay matched the separately checked results byte for byte.

The delayed worker eventually returned an additional contract gap alongside the expected unsafe path. The qualification now requires the entire verdict to match the expected comparison result. This rejects the contaminated run even though it also exited 2. The recorded clean replay contains only the indexed path error. This test refinement leaves both packages, the installer and the consumer workflow unchanged.

## Regression scope

- `npm test` passed 25 tests, including five portable-report tests. The Astro onboarding suite passed. `npm run verify:package` returned 0 across 44 controls with their expected exits.
- The accepted core built at `e98cdfb9284856216d63702f9cd96c8dbc940f7f` checked the release kit with exit 0. The existing complexity warnings in core, driver and profile measured 47, 52 and 42 before and after the change. The maximum in the driver is still the unchanged reviewEvidence function. No thresholds or exceptions changed.
- `openspec validate --all --strict` passed. The [independent review](verification-review.md) covers the local implementation and evidence. This record makes no hosted CI or maintainer acceptance claim.
