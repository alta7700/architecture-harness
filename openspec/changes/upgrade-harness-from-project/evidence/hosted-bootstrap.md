# First hosted upgrade on the 0.2.1 kit

The approved first-use procedure assumes that a workflow-only pull request can pass the legacy required status. On the exact 0.2.1 kit its application job passes the event base as the accepted policy and compares the candidate against that policy. Every path under `.github/` is protected. A changed or added workflow stops the application verifier before it selects tasks. The workflow joins application and architecture evidence before publishing its required status. [Legacy task runner](https://github.com/alta7700/architecture-harness/blob/8b2ca4977248c678f86e39fa0ea3fda110b203e0/profiles/greenfield/delivery/nx/run.mjs) · [Hosted application invocation](https://github.com/alta7700/architecture-harness/blob/8b2ca4977248c678f86e39fa0ea3fda110b203e0/profiles/greenfield/astro/application-ci.sh)

Run `node openspec/changes/upgrade-harness-from-project/evidence/legacy-workflow.mjs` from the Harness repository with Node 24.18.0. The probe executes the original runner bytes from the immutable kit in a temporary Git repository. This isolates the policy check. Database and application qualification remain separate.

| Compared trees | Adapter exit | Observed policy mismatch |
| --- | --- | --- |
| Identical | 0 | Empty |
| Changed existing workflow only | 2 | `.github/workflows/architecture.yml` |
| Added a workflow only | 2 | `.github/workflows/upgrade.yml` |

## Proposed amendment to UPG-03 (pending maintainer approval)

Keep the local review, dual verification and explicit adoption procedure. For a hosted project, require an independently provisioned, target-owned upgrade verifier before an upgrade PR can pass. On an existing protected target with only the legacy workflow, report exit 2, the exact policy mismatch and the missing target-side prerequisite. Preserve the current required status, branch protection and target ref. The launcher can still prepare a local review branch and run its prospective checks.

For a new hosted repository the maintainer can provision the reviewed workflow as part of the initial target before enabling protection. Verify the positive hosted path in such a synthetic repository with the old checker adopted and the upgrade verifier already pinned. Verify the negative first-use path separately against the unmodified legacy target. A managed migration of an existing protected target's CI authority would require a separately designed and approved administrative procedure. The 0.2.1 verifier has no authorization input for that migration. An operator must never infer an exception from an incomplete result.

This would replace the legacy first-use success scenario, UPG-03's first design step and the corresponding section of task 3.1. UPG-01 and UPG-02, the ordinary feature gate, and the proof and decision semantics of UPG-03 continue to apply. The maintainer's approval of `bc21bf8` covers the original design. The proposed change requires a new decision.
