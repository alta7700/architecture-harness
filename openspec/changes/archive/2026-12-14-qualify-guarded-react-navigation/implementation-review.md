# Verification of Harness 0.4.1

| Artifact | Revision |
| --- | --- |
| Approved design | `e646219c58df10447ad01249e0c45ba07c441705` |
| Independent design review | `d2bd95aa9fe2d5e73b57b89380a8079fb135bc15` |
| Package producer | `46c8d4c5b84fcb36f5f8fd1711251dc34bc74ebc` |
| Qualified kit, observer and workflow | `6886218ff9b5ea18548f14c6c2cd6aba2aeb678e` |

## Independent conformance review

The independent reviewer returned **conforms** for the exact producer and kit above. They rebuilt both npm archives from a clean Git export, compared them with the installed pair and the release manifest, and checked the generated workflow pin. The driver's SHA-256 is `5656756071c23eb92be711c09fb3066b5642090674578ae2c0d502222111f62a`. The toolchain's SHA-256 is `a6a8d0cd6267e09a2100b66c0e04274aa219eaa5adf6782eec265bb77ffb1d71`. [Release manifest](https://github.com/alta7700/architecture-harness/blob/6886218ff9b5ea18548f14c6c2cd6aba2aeb678e/profiles/greenfield/navigation/release.json)

Two independent compiler matrices covered 15 route/presentation cases and 11 control-flow cases. Review found that an always-true early return could credit the unreachable tree below it. A subsequent compatibility check found that ordinary setup with loops, switches or try/finally could incorrectly make a reachable tree incomplete. The final implementation distinguishes ordinary setup from control transfers in the render function's own scope. The matrices include a constant guard, an unconditional loop, a non-returning call in a variable initializer, a nested event handler and a proven wrong link alongside unresolved routing. Both matrices passed on the installed driver.

The reviewer also exercised the original caller's unchanged application checkout and existing built bytes, with a disposable database, its own HTTP host and the actual plain-text contract. The packaged compiler resolved one mounted router, one route set and both pages with zero gaps or violations. Both failure paths served 404 text/plain. All 20 Chromium observations passed. The transferred admin digest matched the original build. The project keeps its private evidence and makes its own adoption decision.

## Qualification controls

The archived [0.4.0 reproduction](evidence/README.md) shows that the original HTML contract passed and a heading-free text contract was rejected. Its isolated source controls cover the early return, fragment, JSX alias and list. The candidate exercises those cases individually and in a built two-page app. The cold deep link serves the React shell, the component renders its sign-in form and the session reaches the approved page. Changing only that form's heading produces a logged-out landmark violation. The old server-rendered login and its HTML unknown-page heading retain independent coverage.

A wrong content type, status or HTML heading produces a violation. An unavailable response produces incomplete evidence. The neutral host, application and worker use synthetic records. Their reports and uploaded bytes are checked for private canaries. [Controls and reproduction commands](https://github.com/alta7700/architecture-harness/tree/6886218ff9b5ea18548f14c6c2cd6aba2aeb678e/profiles/greenfield/navigation)

## Reproducing the distribution

On Node 24.18.0, all 67 root regression tests passed in a clean checkout of the producer. The packaged navigation suite passed all 42 tests and the historical fixture passed its five host tests. The package self-check returned 0 and its intentional self-violation returned 1.

Reconstructing 0.4.0 with the current kit and its genuine previous neutral project commit reproduced the previously installed runner, driver shrinkwrap and toolchain fingerprints byte for byte. Reconstructing the adopted 0.4.1 synthetic project with `install-project` produced the same three files as `install-navigation` and both published archive hashes. Workflow generation from the old kit retained its original commit; generation from the candidate pinned `6886218`. The hosted qualification includes a separate 0.4.0 distribution reconstruction.

## Local driver, application and transfer

The installed driver ran against both synthetic project layouts. Each triple records the driver, application and independent join exit codes. The driver checks the source inventory. The application and join also check the served build.

| Project and case | Driver | Application | Join |
| --- | ---: | ---: | ---: |
| Standalone React, previous contract without navigation | 0 | 0 | 0 |
| Standalone React and Astro + React, guarded two-page admin | 0 | 0 | 0 |
| Both layouts, shell response for a missing asset | 0 | 1 | 1 |
| Both layouts, a proved violation with missing observations | 0 | 2 | 2 |

The passing admin produced 20 successful observations. The combined failure produced 12 passes, one confirmed violation and seven gaps. Moving the evidence and built assets to fresh directories reproduced the join results without a database connection. In the mixed layout, both an absent storefront and admin bytes supplied as the storefront returned 2 and preserved the React violation. Two production Docker workers ran application tasks as UID 1000. Their separately transferred builds passed the production join.

The reviewer closed the existing BUD-01 warning in the neutral application's MoveCopy component. The component has complexity 13 against a warning threshold of 10. Its source blob is identical across the compared revisions, and the change touches the route checker and its qualification.

## Hosted qualification

The standalone React and mixed Astro + React application jobs exercised the same case matrix on GitHub Actions. Each production worker reported UID 1000, 20 passing navigation observations and the neutral admin SHA-256 `7663080fcfc2fb444d16f17ac3290c307dfb41d9f96cbe73ff4cde491fc62ab6`. Separate jobs downloaded the evidence and built assets, repeated the positive and negative controls and joined the two production worker reports against the transferred bytes. All four jobs passed on the qualified kit. [Workflow run and artifacts](https://github.com/alta7700/architecture-harness/actions/runs/49303635593) · [Standalone React join](https://github.com/alta7700/architecture-harness/actions/runs/49303635593/job/151708603933) · [Mixed join](https://github.com/alta7700/architecture-harness/actions/runs/49303635593/job/151708603759)

The separate architecture workflow passed the accepted-base project check, candidate package validation and clean control. Its two intentional fixture jobs propagated their violation and incomplete verdicts as failures. [Architecture verification](https://github.com/alta7700/architecture-harness/actions/runs/49303635632)
