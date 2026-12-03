# Applying the catalog to a library project

Use the [Library/B1 binding](../README.md#bind-a-rule-to-the-project) and [catalog revision 1](https://github.com/alta7700/architecture-harness/blob/004fa2bfc896b688b2ce3156256c447b9baaceb9/docs/constitution/rules.json). Each row is an independent change to that binding unless it names another revision. The inputs and verdicts are synthetic. They state acceptance expectations for a future profile. Actual tool runs are identified separately below.

## Write ownership

Every row exercises OWN-01. The first profile checks the proposed build. The shared database role in this example grants the application access to both tables.

| Case | Input and evidence available to CI | Expected verdict and next action |
| --- | --- | --- |
| W1 · Owner | A call trace starts in Catalog's price repository and ends in a write to `price`. B1 maps that dataset to Catalog. | Pass the owner-write control. Reviewer retains the trace and binding revision. |
| W2 · Public request | Loans calls Catalog's public `setPrice`. Catalog validates the request and its repository writes `price`. There is no write by Loans. | Pass OWN-01 and DEP-01. Reviewer checks the public boundary and identity of the actual writer. |
| W3 · Foreign writer | A Loans adapter issues a direct update to `price` through the shared client. The target resolves to Catalog. | Fail CI. Implementer removes the foreign write or delegates it through Catalog before acceptance. |
| W4 · Unknown target | A Loans helper can write to any table name supplied as an argument. A sample call uses `receipts`. CI cannot establish the complete target set. | Fail CI. Implementer constrains the helper or uses an owner-specific operation. A passing sample call cannot close the finding. |
| W5 · Constrained target | The helper can write only `receipts`, and the binding assigns that dataset to Loans. A separate variant permits both `receipts` and `price`. | Pass the first variant. Fail the second for the known foreign target. Reviewer checks the full set in each variant. |
| W6 · Ownership reassigned | In a predecessor binding, Loans owned price. B1 now assigns it to Catalog. Evaluate the Catalog write in W1 and propose the former Loans writer from W3 against B1. | The Catalog control passes. The former writer's build fails. Implementer can use W2 for requests from Loans. Keep both results with the B1 ownership decision. |
| W7 · Attempted override | A contributor edits project settings to permit the W3 write without a maintainer decision. | GOV-01 retains B1. OWN-01 still fails. Reviewer returns the write for correction. An exception record cannot make it accepted greenfield debt. |
| W8 · Known target, unresolved owner | The writer names the new table `discount` literally. Its binding is missing. In a separate variant, two contexts both claim it. | Fail CI in both variants. The target is known but its owner is unresolved. Record one accountable context in the binding and verify the actual writer before the change can pass. |

The [Research trial](../../research/phase-1/comparison/observations.md) reproduced a checker exit of zero on a foreign write. It supplies evidence for the need to test W3 separately from graph checks. It did not run the future ownership check described here.

## Dependencies and evidence

| Case and rules | Input and evidence | Expected verdict and next action |
| --- | --- | --- |
| D1 · DEP-01 | A Catalog storage adapter imports a domain type. Loans imports Catalog's public entry. Neither introduces a cycle in B1. | Pass. Reviewer retains the two allowed edges as controls. |
| D2 · DEP-01 | `catalog/domain/price` imports `catalog/storage/rows`. The source and target layers are declared in B1. | Fail CI on direction. Implementer restores the inward dependency. |
| D3 · DEP-01 | `loans/checkout` imports `catalog/domain/title` directly. | Fail CI on the internal cross-context import. Implementer uses Catalog's public entry. |
| D4 · DEP-01 | Loans already calls Catalog. A different file in Catalog imports Loans' public entry. No individual file imports itself transitively. | Fail CI on the aggregated Loans → Catalog → Loans cycle. Reviewer records both edges. |
| D5 · EVD-01 | A required checker is missing. A wrapper reports exit zero and supplies an empty report. | Incomplete, acceptance blocked. Implementer restores the check and produces evidence for this revision. |
| D6 · EVD-01, DEP-01 | A valid JSON report contains the mandatory D3 finding. Its serializer exits zero. | Fail on the finding. Reviewer reads the report using the selected reporter's semantics. |

Research independently reproduced the [context cycle](../../research/phase-1/findings/A05.md), [reporter exit behavior](../../research/phase-1/findings/A06.md) and [missing-checker case](../../research/phase-1/findings/A12.md) on pinned tools. Their inputs and commands are in the linked reports.

## Budgets

In B1, `Catalog/pricing` now depends directly on five other project modules: currency, rounding, products, taxes and promotions. All five edges are permitted. These are fixture values for BUD-01. The threshold comparison is strictly greater than four.

| Case and rules | Input and evidence | Expected verdict and next action |
| --- | --- | --- |
| B1a · BUD-01 | Five distinct module dependencies. Reviewer checks the diff and records that each belongs to an approved operation and none moves pricing behavior outside Catalog. | Warning. Independent reviewer closes it with this explanation. No separate maintainer decision is due. |
| B1b · BUD-01, APR-01 | The proposed way to reduce fan-out moves price calculation into Loans. | The warning stays advisory. Reviewer brings the ownership change and alternatives to the maintainer for a design decision. |
| B2 · BUD-01 | The function complexity in `Loans/checkout` is twelve, then thirteen in a modified case. B1's hard maximum of twelve was approved before the first feature. No exception applies. | Twelve passes. Thirteen fails the build. Implementer revises the function. |

For the four independent promotion cases, suppose a contributor proposes making the existing fan-out threshold a hard limit. Calibration evidence, when present, is a record of actual changes in the project being evaluated, including legitimate dependencies and the review cost of false alarms. In this **synthetic** record, two accepted changes at four preserved the boundary, and review of two changes at five found duplicated responsibility. These observations illustrate what a maintainer can inspect. They do not set a default for other projects. The approval, when present, names the metric, module, strict comparison and new severity. The next measurement is five in each case.

| Case and rules | Calibration | Explicit promotion approval | Expected verdict and next action |
| --- | --- | --- | --- |
| P1 · BUD-01 | Absent | Absent | Warning. Reviewer records the disposition under B1. |
| P2 · BUD-01, GOV-01 | Present | Absent | Warning. Maintainer may decide the proposal. Calibration alone changes no threshold. |
| P3 · BUD-01 | Absent | Present | Warning. Collect project evidence before promotion takes effect. |
| P4 · BUD-01, GOV-01 | Present | Present | The new approved binding takes effect. Five exceeds the hard limit, so CI fails. Implementer addresses the breach. |

## Conditional pattern

| Case and rule | Input and evidence | Expected verdict and next action |
| --- | --- | --- |
| T1 · PAT-01 | A synchronous title lookup proposes an outbox. The design identifies no event, delivery guarantee or failure requiring one. | No outbox obligation follows. Reviewer returns the pattern choice for justification or simplification. |
