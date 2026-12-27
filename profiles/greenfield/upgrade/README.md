# Upgrade Harness from the project root

The first supported project uses the mixed Astro/React profile, one PostgreSQL 18 store, an adopted SQL migration inventory and the published 0.2.1 checker. The launcher can prepare a direct 0.3.1 upgrade in a local repository with a `dev` branch. The project keeps its original application, transactions, OpenAPI contracts, task inventory, budgets and previous decisions.

## Install on macOS or Linux

Use Node 24, npm, Git, Docker with a running engine, a PostgreSQL client on PATH and network access to GitHub and npm. The account connecting to the disposable PostgreSQL 18 service needs permission to create and drop scratch databases. Supply a dedicated connection whose database name ends in `_test`. The application worker starts its own PostgreSQL container. Hosted publication also requires the GitHub CLI.

Run this in the consumer checkout. The command verifies the downloaded file before installing it.

```sh
stage=$(mktemp -d)
pin=5783d25adc890ad0e68a847a9ee026242e0299fc
hash=fb20e2433fc8356afe72fad519ab4f1a63f14b00c70619aa5d21a8934dca23e8
curl -fsSL "https://raw.githubusercontent.com/alta7700/architecture-harness/$pin/bin/harness" -o "$stage/harness" &&
  (cd "$stage" && printf '%s  harness\n' "$hash" | shasum -a 256 -c -) &&
  mkdir -p "$HOME/.local/bin" &&
  install -m 755 "$stage/harness" "$HOME/.local/bin/harness"
export PATH="$HOME/.local/bin:$PATH"
harness --version
```

On Linux the equivalent digest check is `sha256sum --check`. The launcher obtains a pinned verifier from the official Git repository, verifies cached Git objects, rebuilds the two npm archives for each release and checks their published hashes. Cache Git objects outside the checkout with `XDG_CACHE_HOME`. [Launcher pin](distribution.json) · [0.3.1 package pins](release.json)

## Prepare the proposal

Set `HARNESS_POSTGRES_URL` through your shell or secret manager, then run the following command at the project root.

```sh
harness upgrade --to 0.3.1 --base dev
```

The report identifies the target commit B, a settings commit O and a local review branch. Compare them with `git diff B O`, using the full IDs printed by the command. The effective rule inventories, changed fields, old and new archive identities, ownership schema binding, journal observations and retained budgets are in `.architecture/upgrades/proposal.json` at O. Raw reports live in a fresh external evidence directory per attempt. Use `--evidence-dir /absolute/path` to choose its parent.

Preparation checks B/B with the original released checker and runs all adopted Nx tasks without cache. It reconstructs the proposal from Git objects, checks the target OWN-01 adapter and independently measures the application database, installed checker and toolchain while running the tasks on O. It checks the served storefront artifact. Expect multiple isolated installations and browser runs. The selected feature in B remains available for feature work. Each baseline explicitly runs with no selected feature.

Exit 0 identifies a completed phase. Read the phase before using the receipt. Exit 1 reports a verified failure. Exit 2 identifies incomplete evidence. Resolve the cause and rerun from the same base. A changed target, divergent review branch or conflicting customization requires a new comparison. The historic `--to 0.3.0` path uses that release's own packages and reports incompatible legacy observers by command.

## Review and adopt locally

1. Give the independent reviewer the B-to-O diff, the prospective receipt and the reported `review-context.json`. The reviewer supplies a UTF-8 JSON object containing all fields of that context plus `role: "reviewer"`, `actor` equal to the adopted reviewer, `verdict: "approve"`, an ISO calendar date in `date` and their explanation in `reason`. Obtain the SHA-256 of those exact bytes directly from the reviewer. Keep the record outside the project.
2. Run the first command below. It creates review commit R and emits the complete proposed adoption document J, its SHA-256 and the exact `owner-statement.json` to authorize. Give the owner R, the actual J and its digest. Obtain the owner's decision from their established channel and their SHA-256 of the external statement bytes. Keep that record outside the checkout too.
3. Run the second command to construct decision commit D, verify its D/D baseline and full uncached application, fast-forward the target, replay the integrated baseline and recheck the original B/B. Omit `--integrate` to verify D on the review branch first. The checked-out target needs a clean tracked index/tree and no conflicting untracked path. A changed target or occupied review branch is reported. After interrupted integration, `harness upgrade --to 0.3.1 --base dev --resume` rechecks an already upgraded target and its historical baseline.

```sh
harness upgrade --to 0.3.1 --base dev --resume \
  --review "$REVIEW_FILE" --review-sha256 "$REVIEW_SHA256"

harness upgrade --to 0.3.1 --base dev --resume --integrate \
  --review "$REVIEW_FILE" --review-sha256 "$REVIEW_SHA256" \
  --owner "$OWNER_FILE" --owner-sha256 "$OWNER_SHA256"
```

## Publish to an already authorized GitHub target

The maintainer accepted the local workflow at `11d252b`. This GitHub path still awaits an end-to-end trial with two independently authenticated actors on a protected consumer PR. [Acceptance scope](../../../docs/adr/0006-local-project-upgrade-acceptance.md)

Use `--pr` at each review stage to publish the current review ref through the project's GitHub origin. The local proposal survives a missing remote or admission prerequisite. On publication the launcher rechecks the fetched remote identity, protected default branch, configured status publisher and project authority. An existing protected legacy workflow rejects changes to its own authority. Its first-use attempt returns exit 2. Initial provisioning belongs to the project administrator.

During initial setup the administrator binds `.architecture/upgrade-authority.json` in the protected inputs of the historical adoption. It records `engine` (the full verifier commit pinned by the launcher), `target`, `requiredStatus` (`architecture-harness/project`) and two records, `reviewer` and `maintainer`. Each record holds the adopted `projectActor` label, GitHub `login` and immutable numeric account `id`. Install the result of `hostedWorkflow` with the rendered ordinary consumer template, the pinned engine's `hosted-job.yml` and its full SHA. Require an up-to-date branch and the named status with the GitHub Actions app selected as its publisher. Additional status publishers require separate admission. [Workflow renderer](hosted.mjs) · [Read-only upgrade job](hosted-job.yml)

The two actors issue authenticated comments on that project's upgrade PR. The reviewer posts `Harness review <O> <SHA-256 of reviewer record bytes>`. After R and J are available, the owner posts `Harness adoption <R> <SHA-256 of J>`. Both comments use full hashes. Each actor posts the original decision text in a new comment. The verifier checks the original GitHub author and edit metadata for those exact bytes. Only the exact D event can receive a passing upgrade status. The base-controlled job independently validates the subject, actors, authorizations and actual D/D. The ordinary path continues to verify feature PRs. After merge, repeat `--resume` on a clean checkout of the updated target to verify its actual head and replay B.

## Qualification

The public fixture has a separate React client, an Astro storefront, a single SQL migration, a custom journal and a customized workflow. CI downloads the pinned launcher in the consumer root and exercises a local decision cycle using synthetic actor records. GitHub-authenticated acceptance requires two distinct real participants. [CI workflow](../../../.github/workflows/project-upgrade.yml) · [Local qualification](qualify-local.mjs)
