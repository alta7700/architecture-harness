# Independent implementation review

The project-upgrade reviewer examined the implementation against the approved design `bc21bf8` and the approved UPG-01 through UPG-03 amendment `0f9b053`. A separate transaction reviewer examined the released observer adapter. Neither reviewer implemented the reviewed code.

| Scope | Revision and conclusion |
| --- | --- |
| Driver and toolchain | Producer `0556f34e0e0c2e25852beccdf2293f93b0d0bf1a`, distribution kit `5d24373b7890a2d26ae1482840f87fa4b70bee97`. The transaction reviewer verified archive hashes, live PostgreSQL type resolution and the original three unchanged transaction recipes on a private disposable copy of the first consumer. All nine independent success, fault/rollback and late-access observations matched. A neutral additional test exercised a business refusal. The reviewer closed all adapter findings. |
| Upgrade implementation | The project-upgrade reviewer approved the implementation diff through `bc25a724dc8495baea87b323445111cd09bca175` with no open code findings. All 17 focused tests passed. The transport requires separate real authenticated project actors for hosted decisions. Successful execution of that scenario remains unverified. |
| Published entry | Launcher commit `5783d25adc890ad0e68a847a9ee026242e0299fc` selects that reviewed engine. The file's SHA-256 is `fb20e2433fc8356afe72fad519ab4f1a63f14b00c70619aa5d21a8934dca23e8`. [Distribution identities](../../../../profiles/greenfield/upgrade/distribution.json) |

## Findings resolved

- Historical row counts, joins and null tests still resolve on the live database. For newly recognized forms the reader grants cover reachable table columns across all original observations. An unused CTE fails before granting access. Quoted names containing a dot retain their PostgreSQL meaning. The production write classifier keeps its original grammar.
- The application and architecture jobs measure separate PostgreSQL databases, the target installation, catalog and ordered migration journal. Both phases verify actual task execution and the served artifact. Baseline verification requires equal revisions, an empty change selector and the baseline lifecycle stage. A supported PostgreSQL 18 patch difference preserves a reproducible O. D/D preserves raw report digests and actual observed catalog and migration hashes.
- Local preparation resolves the target from an existing review checkout and guards concurrent writers. Authentication on GitHub binds the external project roles to distinct account IDs and original, unedited comment text. The issuer of the required status must be GitHub Actions. Only a PR originating in the intended repository with the verified branch SHA can be reused.
- The first CI rehearsal correctly rejected a changed reviewer file. The synthetic test had reused that filename for its JSON report. Rehearsal results and independently issued records now have separate paths. [Observed rejection](https://github.com/alta7700/architecture-harness/actions/runs/48439428509)

## Consumer observation

The original 0.2.1 baseline passed on the first consumer snapshot. One full application attempt failed an existing storefront browser assertion and a second clean attempt on the same revision passed all six tasks. The reviewer reproduced a timing gap between completion of an HTTP response and rendering the updated state after an IndexedDB notification. A separate local attempt timed out waiting for a WebGL draw. The upgrade retains the failure of each affected attempt. The consumer's production code and adopted tests were outside this change.

## Verification of published evidence

The project-upgrade reviewer verified the published launcher digest and engine pin, checked the four source and target npm archives, and inspected the artifacts from the successful Linux run at `18368d9`. The reviewer independently checked the external records, decision payload, D/D, post-integration replay, verified no-op and historical B/B. All six tasks, artifact, schema and journal agreed across D receipts. The uploaded Linux artifact contains receipts with hashes of the underlying job reports. The reviewer also recalculated the hashes of the raw original and prospective reports on the private macOS consumer copy. A second reviewer independently reproduced the neutral D/D architecture gate for `e08d405` with all ten required results. The authenticated two-actor protected PR remains unqualified. [Linux qualification](https://github.com/alta7700/architecture-harness/actions/runs/48442865259) · [Qualification evidence](qualification.md)
