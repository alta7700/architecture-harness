# Worked feature approval and conformance review

All decisions, identities by role and verdicts in this example are synthetic. Apply [catalog revision 1](https://github.com/alta7700/architecture-harness/blob/004fa2bfc896b688b2ce3156256c447b9baaceb9/docs/constitution/rules.json) to change `receipt-title` in [Library/B1](../README.md#bind-a-rule-to-the-project).

## What the maintainer decides

Checkout can return the title with the receipt ID, or clients can fetch the title separately. The first choice avoids an extra client request. Its risk is that Loans will decide title or eligibility locally. In the example the independent design reviewer recommends using Catalog's public operation. The maintainer approves that choice for D1/C1 because Catalog can keep its own rules consistent while Loans assembles the receipt. The decision covers these obligations under APR-01.

| Obligation | Concrete source and part | Approved outcome |
| --- | --- | --- |
| Data owners | [Design D1, Ownership](receipt-design.md#ownership) | Loans owns the receipt. Catalog owns title and eligibility. |
| Operation boundary | [Design D1, Checkout boundary](receipt-design.md#checkout-boundary) | Loans calls Catalog's public operation. A refusal prevents checkout. |
| Public response | [Design D1, Checkout boundary](receipt-design.md#checkout-boundary) and [contract C1](receipt-contract.json), JSON Pointer `/$defs/CheckoutResponse` | A successful response contains string fields `receiptId` and `title`. |

The SHA-256 of D1 is `f23338bfdfeebaa2722d9182d8a9cdac0a3c2dd186b5139791f31a9f8b3b1229`. C1 is `cbcff51f34857ed1a23f2a07b72a81485a9f4de15db9aa921c275e6e2ee037ef`. The digests locate the original texts. The affected sections above let the reviewer assess a later file revision by meaning.

## Four independent edits after approval

Each edit starts from D1/C1 and uses APR-01. The reviewer compares the exact changed part with the approved obligation.

| Case | Difference from approved text | Expected verdict and next action |
| --- | --- | --- |
| A1 · Unrelated | C1 `/$defs/StatusResponse/properties/healthy/description` changes from `Service health` to `Service readiness`. Checkout's response and D1 are unchanged. | Reviewer retains checkout approval. Status has its own scope if its meaning needs review. |
| A2 · Editorial | D1 Ownership, first sentence: `Loans owns each checkout receipt.` → `Each checkout receipt is owned by Loans.` | Independent reviewer records this exact diff and rationale: both sentences assign every receipt to Loans. Writer, operation and allowed responses are identical. Keep the original decision and attach that review to the edit. |
| A3 · Material | C1 CheckoutResponse `required` changes from `["receiptId", "title"]` to `["title"]`. | The schema now accepts a title-only response that the unchanged D1 still forbids. Reviewer returns the conflict and example to the maintainer. Reconcile design and contract, obtain independent design review and fresh approval before Apply on a changed obligation. |
| A4 · Uncertain | D1 changes `A refusal by Catalog prevents checkout.` to `Loans observes Catalog's decision.` | It is unclear whether checkout may continue after refusal. Reviewer cannot establish equivalence and requests clarification and a new maintainer decision before Apply on the edit. |

## From implementation review to the model

### First review R1

Suppose `loans/adapter.offer` checks only `!item.withdrawn`, while `catalog/domain.canLend` checks `!item.withdrawn && !item.reserved`. The graph check passes. A reserved, available item would be offered by Loans and refused by Catalog. Under REV-01 the reviewer cites both locations and D1's checkout boundary, and holds acceptance. The implementer removes the copy and calls the approved Catalog operation. [A reproduced analogue from Research](../../research/phase-1/findings/A08.md)

### Corrected review R2

In the corrected example the diff replaces the local decision with delegation. Evidence for the corrected revision includes a reserved-item refusal, the allowed checkout returning the two fields in C1, and the required boundary results. The independent reviewer checks that evidence against D1/C1 and records conformance. The synthetic maintainer accepts the feature. These are expected review outcomes for the example.

### Model update M2

The previous model listed the receipt ID as checkout's only public guarantee. After acceptance, the implementer records “Loans owns checkout receipts. It asks Catalog for title and eligibility. A successful response includes the receipt ID and title to avoid a second client request.” This entry points to the [approval of D1/C1](#what-the-maintainer-decides) and the [corrected R2 verdict](#corrected-review-r2). Under SYNC-01, a model still listing only the ID holds Archive even if the implementation checks passed.
