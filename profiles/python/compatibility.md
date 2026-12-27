# Stage 2.4 · Node 0.4.2 compatibility

## Reproduce from a full clone

Start at the Harness root on the stage 2 branch. Use Bash, Node 24.18.0, npm 11.16.0, Git, Docker CLI with Buildx, OpenSSH and psql 18.3. The host for this run was macOS arm64 with BSD tar. Select an authorized remote Docker SSH context in the environment. DOCKER_ENDPOINT must contain its independently expected SSH URI with a user and host. No global context switch is needed. The endpoint must support OpenSSH multiplexing and loopback forwarding. Choose a short path for the temporary control socket.

```bash
set -euo pipefail
: "${DOCKER_CONTEXT:?set the approved remote Docker SSH context}"
: "${DOCKER_ENDPOINT:?set the expected SSH URI}"
export DOCKER_CONTEXT DOCKER_ENDPOINT
work=$(mktemp -d /private/tmp/ah-node.XXXXXXXX)
profiles/python/node-matrix "$work/matrix"
diff -u profiles/python/evidence/node.txt "$work/matrix/candidate.txt"
```

With a populated host npm cache set npm_config_offline=true. The remote image build still needs the public registry on a cold builder. Keep the raw TAP logs, SSH configuration and temporary paths local. Only the normalized [test and control results](evidence/node.txt) are publishable.

## What is compared

The [historical release](../../openspec/changes/archive/2026-12-15-qualify-row-locks-and-shared-reviews/acceptance.md) selects kit 9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4. [The matrix](node-matrix) checks out that revision and the candidate independently. It refuses changes to Node sources, package inputs, starter, installed toolchain or control suites. Each side runs its own installer on the [same producer and two SHA-256 pins](../greenfield/transitions/shared-review-release.json). This is the candidate's actual Node-only path. Neither side installs the opt-in Python directory. An allowlist removes Python, Python 3, Python 3.14 and uv from command lookup for installation and tests. The suites use the original library bundle and fixtures. The parent-lock unit suite is copied byte for byte beside a link to each installed toolchain to resolve its relative imports.

The comparison requires byte-identical npm archives, runner.json and toolchain.json. [The summary](node-summary.mjs) requires successful TAP with no failures, cancellations or skips. It compares test names and, where the upstream suite records individual observations, the process exits, blocking and gap counts. Direct comparator calls have no CLI exit. Each side runs the upstream assertions on the actual results before normalization. Run-local database names, transaction IDs and clocks are not comparison keys.

## Remote transport

The [test transport](remote-docker.mjs) uses the selected SSH context explicitly on every Docker call, including calls made through the reduced PATH. It forwards only the test's published loopback PostgreSQL ports on a private SSH control connection. Synthetic files and the installed public worker scripts cross the client boundary via tar into unique disposable volumes. The worker receives read-only subpaths at the original targets. Its network, user, resource limits and database socket remain as specified by 0.4.2. Run labels scope cleanup to this invocation.

An initial remote build timed out waiting for registry.npmjs.org. A diagnostic build reported 109 installed packages. The repeat bounds only npm registry transport during dependency image construction with --fetch-retries=0 and --fetch-timeout=20000 and enables HTTP diagnostics. The original npm ci, lock data, excluded lifecycle scripts, test timeouts and verdict logic remain in force. Default registry timeout behavior on this remote builder is unqualified. An earlier local smoke test and interrupted matrix are excluded from the comparison.

This matrix does not qualify hosted CI, delivery, whole-project adoption, a new Node release or the later integrated stage 7 replay.

## Observed matrix

The historical kit and candidate 2d28cb0c47071b8f441666f15e7fd286d8d3ae9f each passed 68 tests, zero skipped, cancelled or failed. The verified remote Engine was 29.10.2 on x86_64. The server reported PostgreSQL 18.7 and the pinned worker image reported Node 24.18.0. The comparison exited 0 and found no containers or volumes left under its unique run label. The normalized files were byte identical with SHA-256 5697cbd0c9733cc9db7ef91ed3592ec0dc456cbd324415cfdf666229554c0409. They include 33 control records. Both installs had driver fingerprint 44cfc88304a0c57f88802653b7d14048ac2d24c9c645cfce2f6906e1d54c15ff and toolchain content fingerprint f19f434605a90bf4b222f4f5fc2a3892a41f972fe6b1d127d1ef2919e5944568.

| Upstream suite | Historical | Candidate | Selected assertions on both |
| --- | ---: | ---: | --- |
| [Ownership](../greenfield/test/ownership-review) | 14 | 14 | Authorized write 0, Catalog writing Storage 1, missing owner 2, foreign effect plus unknown site 2 with blocker |
| [Contracts](../greenfield/test/contracts-review) | 6 | 6 | Four compiled operations 0, unused guarantee removed 1, unknown mount 2, changed refusal rejected |
| [Participation](../greenfield/test/transactions-review/participation.test.mjs) | 7 | 7 | Bound command 0, premature commit and second connection 1, premature commit with unresolved session 2 retaining three findings |
| [Parent lock](../greenfield/test/transactions-review/parent-lock.test.mjs) | 3 | 3 | Key, SQL, privilege and missing evidence checks |
| [Orders](../greenfield/test/transactions-review/order.test.mjs) | 8 | 8 | Real blocking in both orders, compatible readers, lost acknowledgement, closed retry, site substitution and detached session |
| [Claims](../greenfield/test/transactions-review/claim.test.mjs) | 11 | 11 | Arbiter, nullable conflicts, triggers and locking lookup |
| [Composite](../greenfield/test/transactions-review/composite-receipts.test.mjs), [persisted](../greenfield/test/transactions-review/persisted-receipts.test.mjs) and [concurrent receipts](../greenfield/test/transactions-review/receipt.test.mjs) | 19 | 19 | FK position, provenance, precision and two allocating orders |

The first remote attempt failed the baseline renderer, omitted-route control, installed scoped-read trial and swapped price-lock site during the registry stall and cancellation of the stalled builds. All four passed in the full repeat. The separate shared enrollment suite, full Registry parent-lock lifecycle, join and hosted workflows were not exercised in this bounded comparison. These controls do not establish end-to-end release qualification.
