# Project constitution

The [rule catalog](rules.json) is the authoritative policy. To answer “may this change proceed?”, start with the project's binding, read the applicable rule IDs, then compare the evidence for the proposed revision with each rule's consequence. Each rule has an owner, scope, obligation and evidence requirement. Revision `2` adds UOW-01 for persistent commands in transactional stores. The [adoption decision](../adr/0004-owner-local-unit-of-work.md) identifies the change and its first library binding.

Revision `3` adds explicitly approved participants on one PostgreSQL database to UOW-01. The command owner decides the outcome and each participant writes its own data. [Maintainer decision](https://github.com/alta7700/architecture-harness/blob/2845d1a/openspec/changes/verify-postgres-schema-transitions/approval.md)

## Bind a rule to the project

Here is a **synthetic project binding**, `Library/B1`. In an actual project the maintainer records these choices in Git. These values apply only to the worked cases.

| Catalog rule | Project choice at B1 | What the reviewer can check |
| --- | --- | --- |
| OWN-01 | Catalog owns the price dataset. Loans owns receipts. Loans may request a price update through Catalog's public `setPrice` operation. | Trace the context that performs the write and every permitted target. An owner write passes. A change that writes Catalog's price from Loans fails CI, including with a shared PostgreSQL role. |
| DEP-01 | Each context exposes its index as its public entry. Domain code may use domain code. Storage adapters may depend on the domain. Loans may call Catalog through its public entry. | Inspect both the path of a single import and the directions between contexts after aggregating their file-level edges. |
| BUD-01 | In `Catalog/pricing`, warn above four distinct direct dependencies on other project modules. Count a module once, omit self and third-party packages. In `Loans/checkout`, the maintainer approved an initial hard maximum of twelve for the cyclomatic complexity of any one function. Use the classic variant with a base of one. | Compare like units at the same revision. Five distinct module dependencies trigger warning review. A function scoring thirteen breaches the initial hard limit. |

For example, the shared policy says how write ownership works. Binding B1 names Catalog as the owner of price. In [the write cases](examples/cases.md#write-ownership), a reviewer can trace two calls to the same table and explain why only one is permitted. The `owner` field in the catalog identifies the role accountable for the rule. Catalog is the dataset owner in this project. The independent reviewer assesses the evidence. The maintainer approves policy amendments.

## Make and review a decision

1. **Before Apply**, identify the obligations the feature changes and pin the relevant design and contract sections. Present the choice, alternatives, consequences and known questions in the brief. Record the independent design verdict, the maintainer's decision and the reason. APR-01 covers later edits. The [receipt example](examples/receipt-review.md) shows exactly which edits keep approval and which go back to the maintainer.
2. **During verification**, use EVD-01 to distinguish a check that passed from verification that is incomplete. An independent reviewer applies REV-01 to the implementation diff, including business logic that passes graph checks. BUD-01 lets that reviewer close an ordinary warning with a reason. Escalate an architectural choice, such as transferring a calculation to another owner, to the maintainer. Closing a warning does not amend the budget.
3. **At acceptance**, keep the verdict and any corrections with the reviewed revision. After acceptance, sync the affected model and decision history under SYNC-01 before Archive. Discuss newly discovered issues when they surface. Early tasks refine the workflow through use. The later benchmark starts on the maintainer's maturity signal. [Research acceptance](../adr/0002-research-acceptance.md)

## Amendments and exceptions

For GOV-01, show the current catalog revision or project binding, the affected IDs and obligations, the proposed diff, applicability, evidence and reason. The maintainer decides. Publish a new revision in Git for an approved change, keep stable IDs for the same rules, and retain the prior revision. Until approval, assess features against the existing policy. A project override that turns off OWN-01 has no effect on the verdict. [Bootstrap authority and update policy](../adr/0001-bootstrap-direction.md)

For EXC-01, consider a **synthetic** decision in change `receipt-format`. The maintainer permits the B1 hard limit to be exceeded by one point for `Loans/checkout.formatReceipt` during that change. The reason is to retain a verified public receipt format during a split of the formatter. The record names BUD-01, B1, the function, the allowed value of thirteen, that one change and the maintainer's approval. Fourteen is outside the exception. In the next change, thirteen again breaches the limit of twelve. Copying the old record cannot extend it. A longer duration requires a separate maintainer decision, an accountable owner and a verifiable end condition. A confirmed foreign write in a new project must be fixed before acceptance. Detailed migration and extension procedures await a real case.
