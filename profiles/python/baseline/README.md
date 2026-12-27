# Installed Python jobs on macOS arm64

[Adopted base and SHA status checks](../../../examples/python-library-history/adopted.md) · The examples below reproduce the pre-adoption checkpoint.

[Independent review packet](../../../examples/python-library-history/baseline.md) · [Retained results](../evidence/baseline.md) · [PostgreSQL scope](../postgres/README.md)

The selected CI is a **local Git receive hook on macOS arm64**. It uses file transport to a private, disposable bare repository. A trusted controller installs the checker, starts two jobs from a single receive event and queries status separately for that SHA. No hosted service, deployment, branch protection or credential is configured. The two runs here share a machine, user and package caches. Independent clean environment qualification is still required in stage 7.1.

## Preconditions

- Start with full Git history, a non-root account, Bash, Git (tested with 2.54.0), Node 24.18.0, npm 11.16.0, OpenSpec 2.2.0, sandbox-exec and writable private space under /private/tmp. Provision the [exact native binaries](../../../examples/python-library/tools.sha256) including Homebrew Python 3.14.3, uv 0.10.2, Dbmate 2.32.0 and PostgreSQL 18.3. A shim or different build with the same version may fail the digest check. Installers also need the historical driver and worker commits.
- Supply the locked npm dependencies, pinned analyzer wheels and locked uv dependencies from trusted caches provisioned independently of the project. Use offline mode here. Preserve PATH to Node and npm and place the native tools first. Keep the runner free of credentials and unrelated workloads. Linux runners cannot execute this isolation and binary profile.
- Both jobs start private **native** PostgreSQL clusters. The separate discovery regression in the full rehearsal requires the operator's authorized SSH Docker context and independently supplied expected SSH URI, already exported as DOCKER_CONTEXT and DOCKER_ENDPOINT. Use only the designated remote engine. No local fallback or global context selection. The [wrapper](../with-discovery-db) verifies the endpoint, prints the server identity for operator verification and uses SSH loopback forwarding, tmpfs and a run-labelled disposable PostgreSQL container. It needs SSH batch access and the pinned image on that host. No host path mounts. Keep endpoint values and the raw environment log private.

## Stage 5 rehearsal

From the full evidence checkout with those environment variables supplied, run

```bash
export PATH="/opt/homebrew/bin:$PATH" UV_OFFLINE=1 npm_config_offline=true
profiles/python/replay-baseline
```

[The script](../replay-baseline) prints its private work directory. It clones the trusted producer and three independent project bundles. It requires two clean service runs before measuring variants. Inspect local and event/reports/&lt;service SHA&gt; for the two sets of reports, comparison.json for the attempt checks and pin for the separate unadopted job pair. Keep each execution directory distinct. The script succeeds when the controls produce the expected verdicts, including refusal of project admission. A zero rehearsal exit has no authority over admission. The [offline path](../../../examples/python-library-history/baseline.md#rebuild-and-challenge-the-proposals) checks stored data separately.

## Controller procedure for one exact SHA

Use a fresh absolute project checkout and clean producer directory as in the [packet](../../../examples/python-library-history/baseline.md). The example selects the unadopted service at both ends. For later independent qualification the operator must select the approved producer, base, policy, runner pin and candidate SHA **outside the candidate**. Verify the decision and chain externally. Fetch that history from trusted local media. Keep the controller, scripts, installation, reports and policy inaccessible for modification by the candidate. Repeat separately for each SHA, including new working directories and reports. Never import a local job result into the Git event. On a separate clean runner skip the local run and supply only the trusted input history, binaries and caches.

```bash
set -euo pipefail
export PATH="/opt/homebrew/bin:$PATH" UV_OFFLINE=1 npm_config_offline=true
export PRODUCER=021c44eaeda768ea44242cc027516cf0379c2215
runner="$root/producer/profiles/python/baseline"
base=$service
head=$service
work=$(mktemp -d /private/tmp/ah5-controller.XXXXXXXX)
local_code=0
"$runner/run" "$project" "$base" "$head" "$work/local" || local_code=$?
event_code=0
"$runner/event" "$project" "$base" "$head" "$work/event" || event_code=$?
cd "$project"
reports="$work/event/reports"
status_code=0
"$runner/status" "$base" "$head" "$reports" || status_code=$?
printf 'local=%s event=%s status=%s\n' "$local_code" "$event_code" "$status_code"
for job in architecture application join; do
  cat "$reports/$head/$job.exit"
  node -p 'require(process.argv[1]).verdict' "$reports/$head/$job.json"
done
test "$local_code" = 2 && test "$event_code" = 2 && test "$status_code" = 2
```

This last assertion is specific to this packet. **For admission require a successful controller run and separately verified status 0.** A known failure is 1. Missing or conflicting evidence is 2 and may retain blocking findings. Any execution error stops admission. A Git push can return 0 even when post-receive failed. Query [status](status) from the matching project repository. It checks the installed pin and per-job statuses, reruns join on both artifacts and compares the resulting bytes and status. Retain reports by full SHA and execution. Keep the bare receiver and reports private. The event accepts a single new refs/ci/candidate reference in a fresh receiver. It provides no public status service.

[Run](run) installs all three layers from the same clean producer. [The hook](post-receive) drops receive-specific Git variables before invoking it. [The CI entry point](../postgres/ci.mjs) executes both jobs against Git objects. Each job uses separate materialized inputs. Both verify protected migrations and effects. Architecture requires discovery, budgets, both HTTP and Hey API variants, command trials and read trials. [Application](../postgres/application.mjs) always runs locked installation, lint, format, strict typing, isolated domain tests and runtime tests. Only changes confined to existing, individually recognized test files narrow the last pytest selection. Any uncertainty selects all tests.

The controller trusts its Git object store, installation and protected setup. Locked installation disables builds and Python downloads. The pinned wrapper manages the database outside the application test sandbox. Project test processes have temporary working space, restricted writes and loopback access. Architecture uses constrained composition, a database relay and independent server observations. These controls qualify the synthetic subset. They do not isolate arbitrary hostile code on a shared host. Use a disposable dedicated macOS arm64 environment for independent qualification. No job may inherit approval from a successful installation, the proposed settings or a candidate-supplied report.
