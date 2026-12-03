# Tasks

## 1. Put the decision in the feature brief

- [ ] 1.1 Publish the guide under `docs/architecture/`, link it from the architecture index and reference it in the project's `rules.design`. Run OpenSpec 2.2.0 design instructions in a disposable copy. Verify a reader can reach the guide from the emitted prompt and apply it to a cross-owner checkout and a single-owner shelf transfer.
- [ ] 1.2 Include the reason to wait for stock, the separately committed payment event and the 2PC decision criteria. Walk through duplicate payment delivery, coordinator recovery with a prepared participant, and a participant lacking prepare. Have an independent reviewer check the stated business guarantee and alternative in each case.

## 2. Demonstrate the two checkout outcomes

- [ ] 2.1 Provide a synthetic repeatable checkout example with stable attempt and reservation identities and separately committed owner state. Document its command. Exercise a confirmed order rollback and lost acknowledgement after a real state transition in the example. Read final state through the owners, verify the specific reservation and another reservation, and assert that no release was sent for a committed order.
- [ ] 2.2 Delay the first reserve until after a restart and an empty lookup. Race the delayed request with a same-ID retry and assert one decision and no orphan reservation. Restart after a committed reserve with a lost reply, during an unresolved order attempt, and after interrupted or unacknowledged compensation. Assert that an unresolved attempt retains its hold, a retry completes pending work exactly once in effect, and a late writer or duplicate reserve cannot resurrect failed work. An eager-release mutation must fail the committed-order case. Retain the command and observed results.

## Workflow follow-up

- Record independent design review and the maintainer's decision on this revision and its three version 1 obligations before Apply.
- After implementation, present the actual diff, replay results and independent conformance review for acceptance. On acceptance, sync the decision and canonical specification through the usual archive workflow.
