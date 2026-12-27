# Python lending profile

[Start with the independent qualification guide](integrated/README.md) for the supported scope, project history, exact inputs, clean installation, local and Git receive checks and evidence. The [acceptance decision](../../docs/adr/0007-python-lending-qualification.md) covers the synthetic profile. It grants no project adoption or release.

The [stage 7 review guide](evidence/qualification.md) connects both Python runs to the separate Node 0.4.2 comparison, unchanged project checks, join and reproduction commands.

## Stage 2 · Python observation kit

[Adopted stage 5 project and replay](../../examples/python-library-history/adopted.md) · [Evidence](evidence/adopted.md)

[Stage 5 installed application, architecture and Git CI checks](baseline/README.md) · [Evidence](evidence/baseline.md)

[Approval and limits](../../openspec/changes/archive/2026-12-27-add-python-library-profile/approval.md) · [Attribution trial](observation.md) · [Payload and failure mapping](contract.md)

This opt-in experiment installs alongside the historical 0.4.2 Node pair. It targets a full trusted Harness checkout with Git history and the native macOS arm64 [stage 1 tools](../../examples/python-library/tools.sha256), Node 24.18.0, npm 11.16.0 and sandbox-exec. Other builds are unqualified. Existing Node projects continue to use their existing installer. This is a local qualification kit, with no release, policy adoption or readiness claim.

## Clean installation and replay

Run in Bash from the Harness root as a non-root user. A populated npm and uv cache permits setting npm_config_offline=true and UV_OFFLINE=1. Use a new destination. Discard any failed installation.

```bash
set -euo pipefail
export PATH="/opt/homebrew/bin:$PATH"
work=$(mktemp -d)
export CHECKER="$work/checker"
node profiles/python/install.mjs "$CHECKER"
node profiles/python/fixtures.mjs "$CHECKER" > "$work/payload.txt"
diff -u profiles/python/evidence/payload.txt "$work/payload.txt"
node profiles/python/installation-controls.mjs "$CHECKER"
profiles/python/review-controls "$CHECKER"
kit="$CHECKER/python"
"$kit/.venv/bin/python" -B "$kit/worker/probe.py" replay "$kit/first-loan.bundle" "$kit/observation"
"$kit/.venv/bin/python" -B "$kit/worker/probe.py" capture "$kit/first-loan.bundle" "$work/fresh"
```

[The installer](install.mjs) reconstructs the accepted npm pair with the existing installer, copies the trusted adapter and extracts the Python worker, synthetic records, project bundle and locked dependencies from [a separate pin](adapter/worker.json). Rebuild the manifest with the following command and compare against the pinned file.

```bash
node profiles/python/manifest.mjs 337506ade1c6278bf1167a6ae87e350345788e10 | diff -u profiles/python/adapter/worker.json -
```

The SHA-256 of that manifest is ed2487af486621929cf57a9e6e70a6aa582fcae896aec74489166230f45cebed. The live worker imports the reference service, so this slice uses its exact uv.lock without the dev group. No Node package depends on uv or Python. The installer checks the native binaries and passes an absolute Python path to locked uv sync. Specifying only python3.14 originally selected a different build with the same version and failed the runtime digest check. The installed replay checks regular files, the worker inventory, manifest, lock and interpreter before execution. Replay uses only the standard library with site initialization disabled. The trusted adapter and the checkout supplying it remain part of the trust boundary.

## Observed installation controls

The clean install resolved 33 locked packages and installed 15 runtime packages. The installed driver fingerprint was 44cfc88304a0c57f88802653b7d14048ac2d24c9c645cfce2f6906e1d54c15ff. All seven [payload rows](evidence/payload.txt) matched and all 30 observation checks passed again from the installed worker. [Installation tests](installation-controls.mjs) copy only the disposable kit, require an explicit diagnostic and check that no child payload is accepted on failure.

```text
clean installation 0
Python kit pin mismatch for worker/payload.py 2
Missing required Python 3.14.3 runtime 2
```


## Repeat the review controls

A clean clone at c52fc69036e1b71db3c090efdf09963a79d1efaf reproduced all 30 stored and 30 fresh observation results with producer 337506ade1c6278bf1167a6ae87e350345788e10. The corrected pin changes worker/probe.py, worker/reconcile.py, worker/trial.py and observation/results.json. The installed Node reducer checks the exact origin per kind. The original four captures, seven payload result rows, Node archives and example lock remain unchanged. Ruff 0.17.8 passed lint and format on the five worker files and OpenSpec 2.2.0 passed 13/13 strict items.

[Position-by-position checks](review-controls) substitute the next origin or remove one of the other five fields at every link, then remove each client and server record independently. The following counts are expected incomplete verdicts. The violation and escape controls must also retain a blocker. An omitted authorization record can change the set of proved session IDs.

```text
positive 360
violation 468
repeat 116
escape 148
```

## Stage 2 handoff

The implementation starts at face0eec4dd3edfbe62b6cdb6b7563f2198827a5. The common verification revision is 2d28cb0c47071b8f441666f15e7fd286d8d3ae9f. A clean clone at that revision passed the complete Python commands above including all 1,092 position checks, Ruff and OpenSpec strict validation. See [Node compatibility](compatibility.md) for the separate 68-test comparison per installation, remote prerequisites, transport limits and paths still unqualified. The [stage authorization](../../openspec/changes/archive/2026-12-27-add-python-library-profile/approval.md) reserves the next stage for a separate session after independent review.

For one replay from the current revision, set DOCKER_CONTEXT and DOCKER_ENDPOINT for the authorized remote SSH engine before running these commands. The Node matrix reconstructs its two clean checkouts and checks the target before using Docker. Use a short temporary path.

```bash
set -euo pipefail
export PATH="/opt/homebrew/bin:$PATH"
work=$(mktemp -d /private/tmp/ah2.XXXXXXXX)
git clone -q --no-hardlinks . "$work/repo"
cd "$work/repo"
git rev-parse HEAD
git diff --check face0eec4dd3edfbe62b6cdb6b7563f2198827a5 HEAD
CHECKER="$work/checker"
node profiles/python/install.mjs "$CHECKER"
node profiles/python/fixtures.mjs "$CHECKER" | diff -u profiles/python/evidence/payload.txt -
node profiles/python/installation-controls.mjs "$CHECKER"
profiles/python/review-controls "$CHECKER"
kit="$CHECKER/python"
"$kit/.venv/bin/python" -B "$kit/worker/probe.py" replay "$kit/first-loan.bundle" "$kit/observation"
"$kit/.venv/bin/python" -B "$kit/worker/probe.py" capture "$kit/first-loan.bundle" "$work/fresh"
profiles/python/node-matrix "$work/matrix"
diff -u profiles/python/evidence/node.txt "$work/matrix/candidate.txt"
openspec validate --all --strict
test -z "$(git status --porcelain)"
```

## Stage 4 · PostgreSQL

[Installed probes and clean replay](postgres/README.md) · [Recorded evidence](evidence/postgres.md). This qualification uses the stage 3 installation and a separate PostgreSQL extension. It leaves the historical Node line, reference application and adoption decision unchanged.
