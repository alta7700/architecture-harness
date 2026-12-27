# Accepted Python lending profile · 2026-12-27

The maintainer's delegated representative accepted stage 7, including 7.2, and the complete `add-python-library-profile` change within the scope below. This decision closes the [staged authorization](approval.md) under Manual Approval.

| Decision input | Exact Harness revision |
| --- | --- |
| [Approved design](design.md) and all three specification deltas | `deba49d439b592a3b0f430fac6e9869105495e49` |
| Executable candidate tested against Node 0.4.2 | `b0bf2d589c8029ada35acdfbcb769b0a4753bbb1` |
| [Reviewed package](../../../../profiles/python/evidence/qualification.md) including the checkout history clarification | `49aab2ccce56a29b3789b902a15cb9a4f4335044` |
| [Independent conformance review](reviews/07-stage.md) | `2b4bf8fe049a7413931db590b8141da2271549ae` |

## Basis

The representative checked the approved deltas, the absence of executable changes after the candidate, both Python packets, 36 distinct execution IDs and 24 cluster IDs. The [independent operator](reviews/07-operator.md) reproduced the receive-first Git CI and local installation. Each of four job sets gave 0/0/0 and 49 application suite passes. Per pair the reviewer reconstructed 39 observations and 26 negative controls from retained captures.

The representative verified 13 Node manifest entries, 68/68 on each side, 33 matching controls and three byte-identical uncompressed reports. Both installations retained the BUD-01 warning of 13 against 10. The independent reviewer closed the compatibility concern using the unchanged source and policy. No threshold or severity changed.

## Scope and follow-up

- The independent service history runs from [first loan](decisions/01-first-loan.md) through [observation](decisions/02-observation.md), [discovery](decisions/03-discovery.md), [PostgreSQL effects](decisions/04-postgres.md), [baseline adoption](decisions/05-adoption.md) and [return](decisions/06-stage.md). The [protected transition](decisions/06-transition.md) and [example acceptance](decisions/06-return.md) keep their original scope. The example archive remains subject to a separate integrity check.
- Qualification covers the synthetic lending service, one provisioned macOS arm64 account, local file-transport Git receive, offline dependency caches and a shared clock. Node ran on a restricted command path without Python using a warmed remote builder. The earlier timeouts, interrupted runs and disk exhaustion contribute no passing evidence.
- The original issue and list APIs still return numeric IDs. A JavaScript client must use a lossless identifier source for the decimal return path and reject an unsafe number. Acceptance neither widens a grant to a new revision nor qualifies arbitrary applications.
- Synchronize the architecture model, decision history and three canonical specifications with 16 added requirements and 49 scenarios, then archive this change and verify the result. This decision grants no release, publication, rollout or change to another project.
