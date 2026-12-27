# Independently reproduce the Python lending profile

This is the stage 7.1 operator procedure for a **synthetic project**. Start from a trusted, complete Harness history. Use `SHA=d7e8cecaf104eb4c688629fd4885a00fe4119152` for the independent replay. The procedure validates the active change at that revision before running the controller. The independent library lives in Git bundles. Its application, approvals and pin remain separate from Harness. Do not apply its authority to another service.

## What can be tested

- Follow [the first brief](../../../examples/python-library-history/README.md) to [the runnable loan](../../../examples/python-library-history/first-loan.md). The example under [examples/python-library](../../../examples/python-library/README.md) is the early slice. [Discovery](../discovery/README.md) proposes settings. [The adoption record](../../../examples/python-library-history/adopted.md) establishes the reviewed service with active loans.
- [Return under Lending](../../../examples/python-library-history/return-proposal.md) follows the separate project approval. Inspect the [implementation and cost](../../../examples/python-library-history/return-audit.md), [independent comparison](../../../examples/python-library-history/return-comparison.md) and [archive](../../../examples/python-library-history/return-archive.md). The archive has an integrity check only. It has no installed verification grant.
- This replay covers one FastAPI service, direct asyncpg, two Dbmate migrations, one native PostgreSQL 18.3 server per database trial, and two settings variants. See [supported source and contract checks](../discovery/README.md), [SQL, transaction and observer limits](../postgres/README.md) and the [accepted stage scope](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-stage.md). The clock evidence assumes one host. Synthetic identities, controlled faults and stored outbox rows provide no guarantees about production authentication, arbitrary plugins, hostile code or external delivery. Large identifiers require a lossless input source.
- The [separate Node matrix](../compatibility.md) requires a designated remote engine. No Python result qualifies Node. This check grants no release, adoption, acceptance or permission to change a pin.

## External selectors

The controller reconstructs the [D1.4 decision](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-transition.md) using [the trusted selectors](../qualification/select). Check the decision before execution. The selected Harness controller can advance without changing the approved producer.

| Object | Required SHA |
| --- | --- |
| Adopted library base | `a86c8b0d30cea5c32fb3f8844fcd31b238781f27` |
| Measured implementation | `26039a0a8bfcbfa451f6df2767bab52e260769d8` |
| Implementation tree | `864e3a02d3ac4cab3ec25e0048351c067eebfa2e` |
| Installed Harness producer | `b6f9ae55dbdcb8ae088b2a6b1b307b64ed46f751` |
| Trusted package containing both bundles | `f25a6bc8fb8cdca85c2cf7786341c4477bbd8183` |
| External decision | `d4ccb0ce0348c05620cdbfcd4cf41aeca919b403` |
| Reviewed successor settings | `00f5a889c7cbfe9ab51c6e6f466f3e9c7f601a2f` |
| Scoped library pin | `5aa04e14e1b82341efc7664125b934f7881d8621` |

## Prepare the runner

Use a disposable non-root macOS arm64 account with no unrelated credentials. Follow the [offline prerequisites](../baseline/README.md#preconditions). Ensure Node 24.18.0 and npm 11.16.0 are together on PATH, Git 2.54.0, OpenSpec 2.2.0, Bash, sandbox-exec, the [eight native binary digests](../../../examples/python-library/tools.sha256) under /opt/homebrew/bin, and populated default user caches for npm and uv. The [Python lock](../../../examples/python-library/uv.lock), [analyzer hashes](../discovery/analyzers.txt), [consumer lock](../discovery/package-lock.json) and pinned producer installations determine dependencies. No dependencies come from a prior project checkout. The runner needs loopback sockets and permission to invoke sandbox-exec. Avoid nesting inside another sandbox. Check private scratch space before every run. Run one qualification at a time.

Supply the operator-selected full Harness commit as SHA. Inherit DOCKER_CONTEXT and DOCKER_ENDPOINT from the operator's approved remote SSH configuration. This procedure propagates them for consistency and invokes no Docker command. Keep host identifiers and private logs out of Git. Start in the source Harness repository with Bash.

```bash
set -euo pipefail
: "${SHA:?full trusted controller commit}" "${DOCKER_CONTEXT:?}" "${DOCKER_ENDPOINT:?}"
export DOCKER_CONTEXT DOCKER_ENDPOINT
df -h /private/tmp
src=$(mktemp -d /private/tmp/ah7-src.XXXXXXXX)
git clone --no-local -q --no-checkout . "$src"
cd "$src"
git checkout -q --detach "$SHA"
git diff --check 698fe2cff69240ab47bf71a944c80ac5795a7a23 "$SHA"
openspec validate add-python-library-profile --strict
profiles/python/integrated/clean "$SHA"
test -z "$(git status --porcelain --ignored)"
```

[Clean](clean) prints the new private directory. The [controller](controller) starts **receive first**, before any local job directory exists. Each side gets its own controller history, producer clone, external policy store, candidate clone, reports and installed checker. Only the receive side creates an empty bare receiver and pushes the exact implementation to a new refs/ci/candidate over local file transport. Its [post-receive script](pair) clears Git process state and runs the same serial sequence as local against the received objects. The controller independently calls the producer's [status command](../baseline/status) from the project clone and requires a complete hook marker. A successful push alone proves nothing. This CI uses the same host, user, clock and offline package caches. It does not establish hosted CI isolation.

The producer installs its archived Node pair, locked Python worker, discovery and PostgreSQL extensions into a new directory on each side. The [installed jobs](../postgres/ci.mjs) materialize the selected inputs separately. The private scratch root has mode 0700. Packaging uses umask 022 to reproduce historical archive modes. Each successful side removes its own re-creatable checker after verification. On failure keep logs and partial results private, inspect the failed job, free only that run's scratch space and start again from scratch. Never combine partial runs.

## Read and retain the results

Set RUN to the absolute private directory printed by clean. Only use a completed uninterrupted invocation with exit 0. Save a fresh immutable copy outside both checkouts.

```bash
set -euo pipefail
: "${RUN:?private run directory}"
cd "$RUN/packet"
shasum -a 256 -c SHA256SUMS
cat versions.txt archive.txt receive.txt *-status.txt result.json
for side in receive local; do
  for job in architecture application join own foreign unknown mixed; do
    printf '%s %s ' "$side" "$job"
    gzip -dc "$side-$job.exit.gz"
    gzip -dc "$side-$job.json.gz" | node -e 'console.log(JSON.parse(require("fs").readFileSync(0)).verdict)'
  done
done
dest=$(mktemp -d /private/tmp/ah7-evidence.XXXXXXXX)
cp -R "$RUN/packet" "$dest/"
(cd "$dest/packet" && shasum -a 256 -c SHA256SUMS)
echo "$dest/packet"
```

Keep the original compressed bytes, pin, exits, SHA status, summaries, comparison and checksum list together. Inspect for private content before transfer. Provide the packet path, checksum of SHA256SUMS, controller SHA, actual version list, command, result, interruptions and your own findings to the reviewer. An independent operator must inspect the evidence and report limitations separately.

1. Check each status for the selected SHA and exit 2 for an absent SHA. Inspect the three exits **0/0/0** and each join's part digests and executions against the original reports. The [audit](verify.mjs) checks grants, regenerated bindings, tool pin, tasks, observations and coverage. Compare the stable sections in receive.json and local.json. Missing coverage, a removed task, wrong policy and wrong revision must each return 2 even after rehashing. An unknown profile must return 2.
2. Inspect the **separate** [ownership controls](ownership.mjs) on deterministic children of the installed first-loan fixture. The installed PostgreSQL job checks migrations and possible effects on real migrated databases. A dormant owned update exits 0, a foreign Catalog update 1, an unknown owner 2 and the combined case 2 with the foreign finding retained. Check the links, actor, targets, gaps and findings. These limited probes do not qualify a service. Discovery alone stays incomplete even on the approved implementation.
3. Inspect both full architecture reports under discovery and postgres. Expect 28 source files per discovery and budget scope, both normal and preview contracts, 16 precision examples each, 19 SQL sites, 17 access pairs, 38 command trials, 632 command links and 13 read trials. Trace waits, late commit, rollback, lost confirmation and return receipts through the server records and fresh rows. Both application reports require migration and effect checks, full selection and seven successful tasks including strict typing of 48 files, three isolated domain tests, runtime and 49 suite tests.
4. [Compare](compare.mjs) requires separate executions and clusters, identical policy and stable outcomes, independent rechecks and the installed [per-attempt comparison](../postgres/compare.py). Inspect comparison.json for both input hashes, 39 stable entries and 26 adverse controls. File hashes, times and execution identities vary across runs. A difference in a verified business outcome or any missing observation blocks qualification.

## Check retained packets offline

From the Harness root run the following with one or more absolute packet directories. Use the second directory only when a separately executed run is available.

```bash
node profiles/python/integrated/check-packets.mjs "$RUN/packet"
# After independent reproduction
node profiles/python/integrated/check-packets.mjs "$RUN/packet" "$INDEPENDENT/packet"
```

[The offline check](check-packets.mjs) verifies the file inventory and digests, compares report envelopes and stable results and rejects reused execution or PostgreSQL cluster IDs. Compare its manifest hashes with the independently recorded hashes. This detects a copied packet. It cannot establish the identity or independence of the operator. Use clean for fresh installation and semantic rechecks.

## Optional remote discovery regression

Run separately after clean, with [the authorized SSH context and expected URI](../baseline/README.md#preconditions) already exported. Run `df -h /private/tmp` and `profiles/python/integrated/remote-discovery` from the trusted Harness checkout. The [wrapper](remote-discovery) reconstructs the same producer and implementation and repeats [the earlier discovery control](../transition/remote) without granting a transition. The disposable PostgreSQL 18 container receives synthetic data through a loopback SSH tunnel. Check the printed engine, PostgreSQL version and label cleanup. Require discovery exit 2 with only the discovery scope gap, 24 links, both precision matrices and no blocking findings. Keep the compressed report and compare pin.json with the installed pin from clean. The wrapper exits 0 only when the expected control succeeds. This result supplies no clock, transaction or adoption proof.
