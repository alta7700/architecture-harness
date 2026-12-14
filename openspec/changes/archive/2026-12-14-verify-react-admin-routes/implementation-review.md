# Verification of Harness 0.4.0

| Input | Immutable revision |
| --- | --- |
| Approved design | `629096d03d92e86ee491344e60b5116985468b5f` |
| Independent design review | `dabd55ef23e34d8726ae0e8caf222e8eb115a368` |
| Driver and toolchain producer | `016990a1c7134c973525fda44fe4d8428a5c4364` |
| Kit for installation, observer, workflow and join | `523f0605ebceff3687616f3d73ab8a9ad335ce1d` |

The independent implementation reviewer checked the compiler, the installed archives, the observer and the verifier against the accepted design. The driver resolves the mounted React root in a disposable copy with its dependencies installed. The boundary graph uses the original committed sources. Independent Chromium pages let working index and unknown-page probes finish after another route loses its connection. A wrong unknown-page response and a broken route remain visible together.

## Repeatable results

With Node 24.18.0, `npm test` passed all 67 driver regressions. From a fresh installation the independent reviewer repeated all 18 fixture and compiler/browser/join tests using the commands in the [qualification guide](https://github.com/alta7700/architecture-harness/blob/523f0605ebceff3687616f3d73ab8a9ad335ce1d/profiles/greenfield/navigation/README.md). The [release manifest](https://github.com/alta7700/architecture-harness/blob/523f0605ebceff3687616f3d73ab8a9ad335ce1d/profiles/greenfield/navigation/release.json) matches the reconstructed driver and toolchain archives.

| Synthetic project case | Architecture check | Full application check | Join after transfer |
| --- | --- | --- | --- |
| Historical React without routing adoption | 0 | 0 | 0 |
| Adopted React or Astro + React, correct application | 0 | 0 | 0 |
| Declared 404 asset returns the app shell | 0 | 1 | 1 |
| Failing Nx build, a wrong asset response and missing route observations | 0 | 2 | 2 |

On each passing two-page admin, Chromium completed all 20 browser probes. The incorrect asset case returned one violation. The combined case retained one browser violation and eight gaps as well as the separate failed build. Join rejected a missing target, missing or duplicate probes, a different workspace, a stale revision and missing or substituted build bytes. In the mixed project, a missing or substituted public site together with a known React violation returned 2 and preserved the two diagnoses. The independent reviewer also repeated join from separately downloaded or copied artifacts without a database. Both logs and transferred bytes were scanned for synthetic credentials, private text and error markers.

The independent reviewer repeated the final kit join using the real Docker worker report and a fresh unpack of admin.tar. The worker selected the admin target in affected mode with UID 1000, all 20 probes passed, and join returned 0. The independent verdict on kit `523f060` was conformant with no blocking findings.

The independent reviewer closed the advisory BUD-01 warning for the synthetic baseline. The same `MoveCopy.tsx` function measured complexity 13 against a warning threshold of 10 across all feature and baseline revisions. Its source blob was identical.

## Hosted evidence

The [React admin navigation qualification](https://github.com/alta7700/architecture-harness/actions/runs/49291899734) exercises both layouts from reconstructed archives. Per layout, a verification job runs the driver, Nx and the production Docker application command. A separate job downloads the reports and builds and runs join. The production worker runs project tasks with UID 1000 and checks the affected selection. The full mixed case transfers distinct React and Astro artifacts. Job artifacts include the typed join reports and negative control results.

All four hosted jobs succeeded on the kit revision. Both downloaded production reports recorded UID 1000, affected selection, 20 passing probes and the same transferred admin digest as the local worker. Both production joins returned 0. The independent full joins returned 0, 1 and 2 for the expected cases, and the historical React baseline returned 0. [React verification](https://github.com/alta7700/architecture-harness/actions/runs/49291899734/job/151661251590) · [Mixed verification](https://github.com/alta7700/architecture-harness/actions/runs/49291899734/job/151661252063) · [React artifact join](https://github.com/alta7700/architecture-harness/actions/runs/49291899734/job/151666767938) · [Mixed artifact join](https://github.com/alta7700/architecture-harness/actions/runs/49291899734/job/151666768075)
