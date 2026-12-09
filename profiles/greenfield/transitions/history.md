# PostgreSQL transition qualification history

The enrollment rehearsal builds a disposable Git repository with synthetic reviewer and owner decisions. The driver in the separately installed checker processes committed Git objects. Production approvals come from the target project's trusted review and approval channels.

1. Adopt the installed checker on the unchanged application. `approveEnrollment(project, change)` creates separate design, review and obligation approval commits. `authorizeTransition(project, options)` records the future files as data, then records an independent review and a target decision B. Its options include the exact future JSON and SQL bytes, expected catalogs, ordered migration names, migration journal, seed observations and privilege changes.
2. Keep the target branch at B and implement the feature on a separate branch. Run baseline and Apply on B/B. `implementTransition(project, authorization, writeSources)` writes the reviewed inputs and commits the feature at H.
3. Give `closeTransition` a callback that runs the B-pinned checker with a fresh PostgreSQL database for each stage. The first `check` at B/H produces the portable report for the independent review. The callback runs `accept-readiness` at the conformance revision. After it passes, the helper records acceptance, synchronizes the model and calls the archive gate before and after OpenSpec relocation. It writes the resulting raw reports to `before-archive.json` and `after-archive.json` in the external job directory.

```js
const outcome = await closeTransition(project, {
  authorization, implementation, checker, ref, receipts,
  run: (stage, base, head, change) => runInstalledArchitecture({stage, base, head, change}),
  warnings: reviewedWarningReasons
});
```

The helper returns the archive SHA A, its direct child D, the pre-archive SHA and a synthetic target authorization covering A and the exact adoption bytes. D retires feature selection and adopts A as the settings origin. Run D/D without feature selection using the B-pinned checker, an independent architecture replay, full uncached Nx, and the independent report join. Save their raw outputs externally as `baseline.json`, `replay.json`, `application.json` and `joined.json`. Supply the trusted decision file and its externally pinned SHA-256 to the target job. In the target repository run:

```sh
architecture-harness adopt --base "$B" --pre-archive "$X" --archive "$A" \
  --decision "$D" --change "$change" --ref "$target_ref" \
  --authorization "$decision_file" --receipts "$job_directory" --format json
```

`HARNESS_TARGET_AUTHORIZATION_SHA256` pins the bytes of the decision file. `HARNESS_GREENFIELD_TOOLS` locates the B-pinned installed analyzer. The target job obtains the reports from its independently run jobs. The command recomputes policy and migration inventories and advances the ref using B as its expected old value.

The standalone project CI workflow verifies this single-change protocol. In the delivery workflow the strict jobs also retain the architecture and join reports. Deployment requires separate qualification of the delivery composition verifier for the selected release. Its existing approval covers the historical 7cf05a2 distribution.
