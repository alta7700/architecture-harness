# First loan · approval before implementation

**Decision.** The project owner's delegated acceptance representative for the Python profile approves [L1–L5 v1](../brief.md) at library commit `6744c7a27ea34adfc6f5db8120df0b3e5ec555f5` following the [independent review](../reviews/first-loan.md) at `f998d538d4b6bce16e2757321a6e5d66aef246c8`. The owner delegated decision authority for this profile to the acceptance reviewer. The representative made this decision under that delegation.

**Evidence.** The representative compared the brief to Harness design `deba49d439b592a3b0f430fac6e9869105495e49` and restored the example from Harness `f432b2f5fc31fc8a6a9ec4f25caeb9093ac55c89`. History, file identity and integrity checks established the sequence of brief and review before any application code.

**Reason.** Lending protects eligibility and availability through one atomic outcome. The lock order, reader-scoped key and four recovery trials make isolation and duplicate prevention observable. Refusals and retries cannot disclose another reader's rights or receipt. The outbox guarantee ends at persistence.

**Scope.** This decision permits implementation of the first loan under the reviewed obligations. Implementation conformance, acceptance, adoption, return and release each remain outside this decision. Reopen material changes or uncertain equivalence for independent review and a new decision.
