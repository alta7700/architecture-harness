# Stage 5 · independent review before project adoption

**Conforms for tasks 5.1–5.5 and the corrected proposal under 5.6.** I reviewed the work as coordinator independently of the author in the stage 5 implementation session. The separate review agent did not return a verdict. This is my review of `b706a47c43a71f1529133c962c4105ffa8828ce7` through `6623df3edf6f2cf79fe390c92e9d8a9050427e96` against [the authorization](../approval.md), the [design](../design.md) at `deba49d439b592a3b0f430fac6e9869105495e49` and its [milestones](../tasks.md). The [initial excess read](05-initial.md) is resolved. No adoption or approval of a future feature is recorded here.

## Exact project history

| Step | Project revision |
| --- | --- |
| First loan | `03dbec6d50585a8bd01f811608983baa84efd5de` |
| Runnable service | `f8dfb70accd1dc90708470db7a7e7e224ac5ab92` |
| Revised settings | `40f285335f84ec6e33e17b297b846477616f116b` |
| Proposed pin | `934e44b7a3a0662711f992338af2370523b45e39` |
| Independent review only | `24bc4313a6d895fd1e3d16bb93da0601b033fad2` |

The [review bundle](../../../../../examples/python-library-history/baseline-review.bundle) has SHA-256 `13d411cf1104d2e6e70ac02433efcc32e66fffbc996206ccdf4904c000082ccd`. Read `architecture/reviews/baseline.json` from its dev head. I restored the [pre-review packet](../../../../../examples/python-library-history/baseline.md) in a separate directory and ran Git fsck and diff checks. The settings change contains only the three proposed protected documents. The pin adds only the runner. The service tree and generated bindings were unchanged by the correction.

## Reproduction and judgement

I installed all three layers from producer `021c44eaeda768ea44242cc027516cf0379c2215` in a fresh clone using offline caches. [verify-stored](../../../../../profiles/python/baseline/verify-stored) passed the 18 checksums, rebuilt the proposal from both service reports, reproduced all four canonical digests in the packet and matched each stored join byte for byte. The join result was 2 in all three cases with the sole missing base decision. I reviewed the controller and [live records](../../../../../profiles/python/evidence/baseline.md) and independently re-evaluated these results offline. The full live rehearsal was performed by the implementer.

- **5.1–5.2** I followed the application from authentication through reader-filtered page and count in a read-only repeatable snapshot, release and a single injected Catalog lookup. A missing label cannot affect issuance. The project tests interleave a committed closure. For all three architecture captures I checked 13 read observations against the before/after rows, 401 without disclosure, totals of five and seven for interleaved readers and no foreign or returned item. Replaying [projection controls](../../../../../profiles/python/controls/projections.py) rejected all seven changes per capture. Prepared types, decoded values, domain activity and HTTP shape each contribute evidence.
- **5.3–5.4** The normal one- and twenty-row requests use three statements. The variant used 22 at twenty rows. There is no elapsed-time gate. The controlled responder proves only the instrumented call. Each architecture record had 234 command and 33 read links. The two separate executions agreed after per-attempt reconciliation. I repeated the changed-response, missing-observation and combined mismatch controls. They gave 1, 2 and 2 with a preserved blocker.
- **5.5** The [local Git CI](../../../../../profiles/python/baseline/README.md) uses an isolated file receiver and a separate status check by revision. Both full application jobs completed all seven tasks with 27 tests. I checked selection and fallback, mandatory coverage, policy and revision binding and the distinction between receipt of a push and admission. Source and registration witnesses associate eight SQL sites with issuance and three with listing. The probe for moved code and an unapproved route shows why declared intent must remain separate from inferred access.
- **Proposed 5.6 inputs** I independently compared each report's set of operation, table and action triples to the proposal. All ten match. The extra same-owner outbox read gives one finding and exit 1. Issuance only inserts. Its test role cannot read or update the event table and the separate observer retains SELECT. The ordered migrations match the original and the qualified additive Catalog file. The proposal keeps distinct-import budgets at zero and complexity at 3 for Catalog and 5 for Lending, all warnings. No hard limits, exception, runtime cross-owner import or return permission is proposed.

The selected local CI runs on macOS arm64. The recorded installations shared a host and caches. Independent clean-environment qualification and the complete Node comparison remain in stage 7. This review supports presenting the exact settings and pin for a separate decision. Run both jobs and join from the adopted base before treating task 5.6 as complete.
