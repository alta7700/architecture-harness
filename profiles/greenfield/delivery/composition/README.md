# Verify a composed project revision

Use the single-change starter for each feature's design and acceptance. Use the composition verifier for an assembled dev or release candidate. An eligible report identifies the exact software that may enter the separate promotion process. The deployment controller still needs the required application checks, a healthy tested artifact and the owner's authorization.

## Adopt version 1.0.0

Check out the trusted Harness tool revision in a separate directory and install its legacy checker with the [starter](../../start/README.md). Run `node profiles/greenfield/delivery/composition/verify.mjs --pin` there. The digest covers the verifier entry point, its rules for selecting the trusted baseline and its adapter to the historical distribution. The project still pins both accepted npm packages and the installed analyzer contents.

Have an independent reviewer qualify this version against the reproduction cases below. Record the version, exact digest, reviewer and evidence in a project-owned qualification file. The maintainer adopts that file and the delivery configuration in the protected inputs of the project origin. For example, add `.architecture/delivery.json` and `.architecture/composition-qualification.json` to `greenfield.protectedInputs`. The latter contains this shape.

```json
{
  "decision": "qualified",
  "version": "1.0.0",
  "sha256": "<qualified verifier digest>",
  "reviewer": "<independent reviewer>",
  "evidence": "<immutable qualification report or commit>"
}
```

Add the following object to the existing delivery settings. A project can keep its existing delivery settings until it chooses to verify composed candidates.

```json
{
  "compositionVerifier": {
    "version": "1.0.0",
    "sha256": "<qualified verifier digest>",
    "qualification": ".architecture/composition-qualification.json"
  }
}
```

## Run locally or in a trusted CI job

Provide Node 24, Git with `merge-tree --write-tree`, Docker, PostgreSQL 18 and its command-line client. Set `HARNESS_POSTGRES_URL` to a migrated disposable database ending in `_test`. The baseline comes from the protected previous healthy source record. Resolve the candidate SHA from the actual integration event. Supply both independently of the manifest. The trusted controller provides the selected feature records. Fetch their full Git history, including original approvals, verdicts and acceptances. The verifier uses an isolated Git object directory when reconstructing merges. It never switches the consumer worktree to the submitted source.

```sh
node profiles/greenfield/delivery/composition/verify.mjs \
  --project "$PROJECT" --checker "$HARNESS_CHECKER" \
  --baseline "$HEALTHY_SOURCE" --source "$EVENT_SOURCE" \
  --manifest "$TRUSTED_MANIFEST" --output "$REPORT"
```

The version 1 manifest contains `schemaVersion`, `baseline`, `source`, `mode` and an ordered `features` array. The list is empty only for the verified initial application or a verified policy-only transition. Use the release mode from the adopted origin. For each feature supply its OpenSpec `id`, original `approval`, `implementation` and exact integrated Git input `head`. Supply `verdict` and `acceptance` for production eligibility. Full Git IDs are required. The fixture retains complete worked manifests, including A+B on dev and B alone on release.

The verifier reruns the pinned CLI on each original approval and implementation pair and the original conformance gate when a verdict is present. It reconstructs the full Git tree from declared inputs, verifies the source against the trusted policy, and runs structural, ownership, budget, transaction and HTTP checks on that exact source. It verifies the original approved obligations under their own change IDs. The full legacy and joint reports are embedded in its JSON output. Exit 0 means these checks passed, 1 means a known violation, and 2 means verification is incomplete. A dev-only candidate can pass checks with `eligibleForProduction: false`.

Version 1 supports declarative HTTP schema obligations in `contract.json#/operations/<name>`. One obligation can select its operation and a matching OpenSpec HTTP requirement. The exact supported sentence and scenario are shown in the fixture. The verifier checks the live registered route, isolated rendered schema and freshly generated client. Unsupported normative prose, other obligation kinds, or a required integration resolution block. Record a reviewed resolution and qualify the needed verifier capability before using it. Existing accepted HTTP obligations in the baseline are included in every subsequent composition.

## Qualify with a fresh consumer

Run the following command using an empty output directory and a dedicated disposable database. The replay migrates the database, builds the workshop consumer with the pinned Nx inputs, generates independent feature histories and runs the same verifier used by CI. Use `--mode simple` for a simple-mode history or `--mode release` for a selective-release history. The qualifying identities in these histories belong only to the fixture.

```sh
node profiles/greenfield/delivery/composition/replay.mjs \
  --checker "$HARNESS_CHECKER" --out "$OUT" --mode release
```

The runner retains the consumer in `project/`, source IDs in `checkpoints.json`, trusted inputs in `manifests/`, and raw verification in `reports/`. For a hosted matrix, run `--prepare` once, retain the consumer Git objects and manifests, then run `--cases a,ab,b` or the remaining named controls against that output. The cases include individually accepted changes with a clean-textual merge that registers the same live operation twice, a known foreign writer, an unresolved actor, candidate-only settings, an extra change, stale input, a dev-only feature and an unsupported business promise. Inspect each case's observation and expected exit. The positive A+B and B manifests reference the same healthy baseline. Their source SHAs and independently accepted feature sets differ.

### First release and mode-only transitions

For the project's accepted initial application, supply an empty feature list and the same trusted baseline and source SHA. The verifier runs the original full single-revision gate on the adopted application as well as integrated checks. An empty list with any additional application change fails.

To switch modes after a healthy deployment, pass a separate immutable `--policy SHA` from the protected adoption record and give the manifest the same `policy` value. The healthy production SHA remains `--baseline`. The new checkpoint must descend from it, change only the delivery mode and its adoption receipt, and preserve the application, verifier pins, exceptions and budgets. An empty feature list then verifies exactly that policy checkpoint. The deployment controller is responsible for closing or fencing old operations and verifying the live healthy artifact before changing lanes.

If the current dev tree also contains unshipped work, prepare and adopt the mode-only checkpoint with the healthy application tree. A new toolchain or an origin bringing different application bytes requires independent qualification and a separate adoption. The verifier rejects that delta on the mode-only path. After a successful production candidate, include each actual acceptance receipt in the integrated tree. Future candidates check those inherited obligations even when their manifest declares only the next feature.

For the first opt-in of a main-based legacy project with a live deployment, keep that healthy revision as the baseline. The first policy checkpoint may add the exact locked Nx 24 development dependency, its protected task definitions and the delivery/qualification records. Existing locked packages, workspace manifests, runtime code, migrations and architecture rules stay identical. An optional packaging script or CI workflow must be content-bound in the protected `.architecture/delivery-sources.json` map. The original CLI checks the old healthy application and the new adopted source. After the first opt-in the narrower mode-only transition applies.

For a second release with the same settings, the trusted policy SHA can be an ancestor of the healthy source. The verifier checks the policy still applies and reconstructs from the actual healthy tree. Archived feature tips are accepted through the optional `feature.archive` field. Set `head` to that exact archive revision. The original archive gate checks the feature's model and canonical requirements, and the verifier restricts the post-acceptance delta to that feature's lifecycle artifacts.

For opted-in consumers, supply the explicit feature ID for their original single-change commands, for example `run.mjs apply --project "$PROJECT" --checker "$HARNESS_CHECKER" --base "$FEATURE_APPROVAL" --head "$FEATURE_APPROVAL" --change "$CHANGE"`. The controller publishes the selected feature records in its trusted manifest. A shared mutable active-change file cannot describe two concurrent amendments; its existing main-based workflow remains available to legacy consumers.

To exercise a fresh project opt-in after qualification, add `--qualification FILE` to the first replay invocation in a new directory. The supplied independent decision must identify the exact installed version and digest. Its receipt becomes a protected project input before the fixture admits any feature. Omitting this flag builds the separate synthetic role records used to qualify the verifier itself.

For a hosted workshop, generate the project workflows first. Set `HARNESS_TRIAL_WORKFLOWS` to the absolute directory containing `delivery-application.yml`, `delivery-verify.yml` and `delivery-control.yml` when preparing a fresh fixture. The generator installs those exact bytes under `.github/workflows/` and records their SHA-256 values in the protected delivery-sources map before recording the settings origin. An ordinary local rehearsal can omit this variable.

The [independent qualification](qualification.json) binds the shipped verifier to its code revision and [executed cases](qualification-results.json). The [subsequent fresh opt-in](qualified-opt-in.json) records the prior legacy source, new protected origin and actual eligibility after installing that receipt. For the recorded source IDs, check out Harness revision `b89a830` and add `--qualification profiles/greenfield/delivery/composition/qualification.json --mode release --cases first-opt-in` to the replay command. At a later Harness revision the same command verifies adoption of that verifier by the current consumer fixture. Changes to the demo's pinned packaging or workflow bytes produce new Git IDs.
