# Node 0.4.2 compatibility on the exact candidate

This stage 7.2 procedure requires the independent Python packet first. Select the candidate only after all executable changes and both Python packets are committed. Each invocation must complete uninterrupted. A partial historical run, an isolated retry, or reports from different controller revisions cannot qualify either side.

## Scope and immutable inputs

The [original matrix](../node-matrix) reconstructs two clean installations of the [0.4.2 release](../../greenfield/transitions/shared-review-release.json) from full Git history. It runs the same 68 upstream tests and records ownership, contract and transaction controls. [Historical scope](../compatibility.md) and [independent fingerprints](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/02-observation.md#24--historical-node-compatibility) identify the release inputs and limitations.

The [additional check](side.mjs) exercises an unchanged project and a real job join. The original application bundle predates this distribution. Its original runner remains untouched. The historical kit alone builds its standard synthetic React [navigation opt-out fixture](../../greenfield/navigation/qualification-project.mjs) with its installed checker. It exports only the navigation-legacy ref to a private bundle. Both sides clone the same commit and verify the exact tree, code, tests, scripts, database and contract sources against the original library. The candidate cannot regenerate settings. All decisions in this synthetic history are fixture inputs.

| Selector | Value |
| --- | --- |
| Accepted executable candidate for replay (`SHA`) | `b0bf2d589c8029ada35acdfbcb769b0a4753bbb1` |
| Historical Harness kit | `9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4` |
| Release producer | `3d5f59fa27e9fe187edb179f1b20211323046a28` |
| Library before the historical fixture | `dee9f806b678cadf68465ccc08edc81aa3ab995a` |
| Frozen project base and head | `f25262d87ecac2692248240f6a9e37972f74260a` |
| Tree | `8c4f718d502ea1c3a63c13e219ae3725512dc504` |
| Protected .architecture tree | `6d2472505065e4a4ea85a634d8007f1536c18ba2` |
| Reference summary SHA-256 | `5697cbd0c9733cc9db7ef91ed3592ec0dc456cbd324415cfdf666229554c0409` |

The fixture selectors were calculated before live qualification using the historical factory, release manifest, recorded driver fingerprint and producer locks versioned by the same rules as setup.mjs. Live qualification must obtain exactly those selectors from the actual historical installation. A mismatch stops the run.

## Conditions and invocation

Use Bash on macOS arm64 with Node 24.18.0, npm 11.16.0, Git 2.54.0, psql 18.3, BSD tar, SSH multiplexing, Docker CLI with Buildx and trusted default npm caches. Reserve about 1.5 GiB of available private scratch space as a planning allowance. The three lock inventories for this platform have about 258, 46 and 41 MiB of uncompressed package tar data respectively. Filesystem overhead, native Nx caches, temporary installations and system free space vary. Check space before starting. The runner reports space before each side and in private job logs. Run no other heavy checks alongside it.

Export DOCKER_CONTEXT and DOCKER_ENDPOINT with the authorized remote context name and its independently supplied SSH URI. The operator must verify the printed engine identity. No global context change or local Docker fallback is used. The remote engine needs the pinned Node and PostgreSQL images and registry access for a cold dependency build. Only synthetic data and public workers may be transferred. The [transport](../remote-docker.mjs) stages read-only inputs through unique labelled volumes and forwards private database ports over SSH. The remote build retains the original bounded npm registry retry settings. No test timeout is changed.

Start in the trusted full Harness repository with SHA set to the exact frozen Harness candidate. The working repository stays on its current branch.

```bash
set -euo pipefail
: "${SHA:?exact candidate}" "${DOCKER_CONTEXT:?}" "${DOCKER_ENDPOINT:?}"
export DOCKER_CONTEXT DOCKER_ENDPOINT
df -h /private/tmp
src=$(mktemp -d /private/tmp/n7-src.XXXXXXXX)
git clone -q --no-local --no-checkout . "$src"
cd "$src"
git checkout -q --detach "$SHA"
git diff --check 698fe2cff69240ab47bf71a944c80ac5795a7a23 "$SHA"
profiles/python/node-qualification/run "$SHA"
test -z "$(git status --porcelain --ignored)"
```

[Run](run) uses the matrix's command allowlist without Python, Python 3, Python 3.14 or uv. No Python kit is installed. This establishes the Node-only host command path. It does not inspect every executable in the remote base images. The installed Node driver filters its child environment. A private Docker launcher restores the selected context, SSH URI and installed worker path at the CLI boundary. Each side must recover the same server name, ID, version and architecture even from an empty environment with only PATH and HOME supplied.

## Evidence and adverse controls

Each side uses [install-project](../../greenfield/start/setup.mjs) in another fresh directory, then verifies both archive hashes, installed driver, toolchain content, runner and shrinkwrap against the release and project. It provisions distinct architecture and application databases in its own temporary PostgreSQL container. The [baseline runner](../../greenfield/start/run.mjs) must cover all six rule families and every required scope. The independent [Nx job](../../greenfield/delivery/nx/run.mjs) runs the full uncached inventory of this historical opt-out fixture, which is one contract target. The routed UI and wider library suite are outside that fixture.

The consumer [join command](../../greenfield/astro/join.mjs) comes from the corresponding trusted kit and calls the installed schema verifier. With equal base and head, the workflow's baseline mode must return 0 for the two genuine reports. On separate application report copies, substitute the parent commit for the head, the parent commit for the policy revision and a zero digest for the effective policy. Each must return 2 with the expected mismatch diagnostic. These are report substitutions only. The fixture stays clean.

Set RUN to the printed private directory. Inspect the original reports and adverse diagnostics alongside the [cross-check](compare.mjs). The output packet includes the two normalized TAP summaries, selected owner, actor, target and reason fields, both pairs of compressed reports, both original joins, per-side findings and comparison. The 33 records per side comprise six passing, eight violating and fifteen incomplete processes plus four direct comparisons. Both sides must agree with the fixed evidence and each other. Raw TAP hashes identify the private originals.

```bash
set -euo pipefail
: "${RUN:?private directory}"
(cd "$RUN/packet" && shasum -a 256 -c SHA256SUMS)
for side in historical candidate; do
  tail -9 "$RUN/m/$side.tap"
  cat "$RUN/packet/$side-join.json"
  gzip -dc "$RUN/packet/$side-joined.json.gz"
done
cat "$RUN/packet/comparison.json"
```

Only retain a successful packet after inspecting it for private data. Keep raw TAP, logs, endpoint details, credentials and scratch paths private. Inspect both label cleanup results, one in matrix.log and one on the controller console. On failure record the actual exit and diagnostic, discard only the failed run's disposable dependencies and repeat the whole invocation. Preserve the historical pins, project settings and failure thresholds.
