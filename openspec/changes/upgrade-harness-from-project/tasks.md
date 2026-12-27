# Tasks

## 1. Distribute and resolve the launcher (UPG-01)

- [x] 1.1 Package the standalone 0.3.1 launcher, immutable release catalog and verifiable first-use instructions. Exercise the published bootstrap path on a project-only clone with an empty cache on macOS and Linux. Record the exact upstream identities and launcher digest.
- [x] 1.2 Resolve the adopted 0.2.1 release, install the two historical distributions and the new 0.3.1 pair and verify their locks, producer, driver and toolchain identities. Exercise unknown versions, changed artifacts, mismatched source pins, a corrupt cache and a verified already-current request.

## 2. Prepare reviewable upgrades (UPG-02)

- [ ] 2.1 Implement target resolution, isolated preparation, local review branches, explicit PR publication and deterministic reports. Test project edits, interrupted network or database work, retry after branch or PR creation, two concurrent writers and a changed target. Qualify preparation from local dev without a project remote, and revalidation on later PR publication.
- [x] 2.2 Derive the target runner, lock and nested toolchain fields. Stage only B's accepted migration inputs on disposable PostgreSQL 18, measure and independently reproduce the full and business catalog and ordered journal. Verify original observations on 0.3.1 and the compatible and incompatible 0.3.0 controls. Test drift, unsupported inputs, missing observations and rejection of a non-test database.
- [x] 2.3 Implement and document the CI template comparison, conflict reporting and effective policy diff. Test a non-default workflow customization, extra protected paths, local thresholds, historical selector and deliberately incompatible or scope-widening edits.

## 3. Verify and adopt from the trusted target (UPG-03)

- [ ] 3.1 Qualify the incomplete legacy first-use control and the initially provisioned 0.3.1 verifier with one trusted status publisher. Implement trusted dispatch, proposal re-derivation and old-baseline/prospective checks with real installers, distinct databases and isolated application work. Show that an ordinary feature and a mixed upgrade/feature change cannot enter the upgrade path. Exercise an uncovered hosted branch, an actual failed prospective task and a prospective receipt substituted for D/D.
- [ ] 3.2 Bind the independent review and maintainer authorization to the exact settings candidate. Prove the real adopted baseline, full uncached Nx inventory and independent join before merge and replay on the merged target. Exercise missing or stale authority, extra post-review bytes, moved target, mismatched receipts, wrong artifact and original baseline replay, and a genuinely approved O followed by a substituted decision payload. Qualify authenticated hosted and independently authorized local-only adoption through final integration and replay.

## 4. Qualify, review and close

- [x] 4.1 Run the documented first-use path locally and in hosted CI on a neutral mixed storefront project with a single SQL migration, custom journal, prior accepted feature and project-specific workflow. Publish the exact revisions, statuses, normalized evidence and recovery results. Keep actual consumer adoption separate.
- [ ] 4.2 Obtain independent implementation review against UPG-01 through UPG-03. Present the exact release and evidence to the maintainer. On acceptance record the decision, synchronize the model and archive the change.

## Qualification status

[Qualification evidence](evidence/qualification.md) records the first-use distributions, original and prospective checks, local integration and historical replay. The maintainer accepted the local workflow at `11d252b` on 2026-12-10. Its requirements are now in the [canonical specification](../../specs/project-harness-upgrade/spec.md). [Acceptance decision](../../../docs/adr/0006-local-project-upgrade-acceptance.md)

Tasks 2.1, 3.1 and 3.2 retain the positive protected consumer PR trial. It requires two authenticated actors and a passing required status on the exact adoption commit. Task 4.2 remains open for acceptance of that path and archival of the whole change.
