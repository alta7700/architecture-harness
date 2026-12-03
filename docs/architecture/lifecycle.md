# A receipt change from brief to archive

This walkthrough has one functional change, `receipt-title`, in a small synthetic library. Its Git history is reproducible with Python 3, Git and OpenSpec 2.2.0. All role decisions, warning dispositions and Harness outcomes inside the fixture are examples. The script runs actual Git ancestry and content checks, OpenSpec Archive and strict validation.

```sh
python3 docs/architecture/examples/receipt-history.py
```

With Node 24, add `--check-handler` to execute four calls against the corrected TypeScript handler. It returns both string fields on success, refuses a reserved book, and rejects a null title or numeric receipt ID. To inspect the commits interactively, pass `--keep <new-directory>` to the [exercise](examples/receipt-history.py). It prints the full IDs for each label below. For example, on a laptop and in CI the proposed CLI would receive base `464e1958e3e4fec7a829719a180d15e4c7d62025` and corrected head `28047a69a1ae53df1c79a655062feefb85e57a7f` for this history. A production run additionally needs the project's adopted pins, complete required inventory and observed evidence.

## Accepted library cycle

The reference library exercised these transitions on `move-copy-between-shelves`. After the maintainer accepted implementation `72a246a`, the archive gate returned 2 on acceptance commit `7844c92` because the model locator was still missing. Storage synchronized its public operation, transaction binding and placement rules at `0daa843`. The gate returned 0 at `15a2f65` with that locator and again at native archive `dee9f80`. Both reports resolved the same five receipts and 22 obligation selectors. The repository and CI replay these gates with the project's pinned checker. [Reproduction](../../profiles/greenfield/library-replay.md) · [Canonical placement contract](../../examples/library/openspec/specs/copy-placement/spec.md)

## What the maintainer decides

Return the title with the receipt, or let the caller request it separately. The former saves a round trip but gives Loans an opportunity to copy Catalog's eligibility logic. The functional delta requires a successful checkout to include the identifier and title. The design requires Loans to ask Catalog whether checkout is allowed. Catalog's refusal prevents checkout. The reviewer brings this ownership question into the initial brief.

| Obligation at design commit D | Defining parts within the same change | Observable guarantee |
| --- | --- | --- |
| Data ownership | `design.md#ownership` | Loans owns each receipt. Catalog owns titles and eligibility. |
| Operation | `design.md#checkout`, functional spec `specs/receipt-response/spec.md` | Loans calls Catalog for the decision and title. An ineligible book yields no receipt. |
| Public response | Functional `Receipt title` requirement at `specs/receipt-response/spec.md`, `design.md#checkout` and `contract.json` at `/operations/checkout/success → /$defs/Receipt → /$defs/Title` | A successful response contains string fields `receiptId` and `title`. The shape and the title type both matter. |

B is the accepted project revision. D contains the proposed spec, design and contract. The independent reviewer records the design verdict at R. The maintainer's P decision refers to R, the selected D parts and the reason. The pre-Apply comparison B..P shows no feature implementation in `api/`. A gate with only native OpenSpec readiness and no P returns 2. With the reviewed, complete decision and the same obligations it returns 0.

### Each edit starts from that approval

| Edit or ordering | Reasoned disposition |
| --- | --- |
| Change only the separate status operation's description. | The status selector and its dependencies are disjoint from checkout. Retain the checkout decision. A separately shipped feature needs its own review. |
| Edit `Loans owns receipts.` to `Receipts are owned by Loans.` | The independent reviewer attaches this exact diff and both revisions. Both sentences assign every receipt to Loans and preserve the same operations and responses. Retain P with this equivalence record. |
| Remove `title` from Receipt's required list, or change the transitively referenced Title type from string to string-or-null. | The first permits an ID-only response, the second permits null. Both violate the guaranteed response at D, even if the operation selector is unchanged. Review the revised inventory and seek a new maintainer decision. |
| Replace `Refusal prevents checkout.` with `Loans observes the answer.` | Continuing after refusal may now be possible. Hold Apply and bring that uncertainty to the maintainer. |
| Add a promised `dueDate` to this feature outside all its original selectors. | Compare the functional delta and actual diff with the approved inventory. The original decision covers the original obligations. Hold further implementation until an independent reviewer and maintainer address the new guarantee. |
| Implement the original scope at I, then approve `dueDate` at a second checkpoint P2, then add its implementation at I3. | Verify P → I → P2 → I3 ancestry. Inspect the diff through P2 for each obligation. Retain I under P and allow the added implementation under P2. |
| The code returning `dueDate` was already present at I. | P2 is late for the new obligation and cannot qualify that submission. An uncertain classification also holds the gate. Retain the evidence of the original work. |
| Approval for the initial feature first appears after its implementation, or the branch was squashed. | A known reversed order holds acceptance. After a rewrite require the retrievable original approved chain and a match of its reviewed inputs to the submitted tree. Without that evidence the result is incomplete. |

## From code to a human verdict

At I1 the implementation in `api/loans.ts:1` checks only whether the book was withdrawn. The owner in `api/catalog.ts:1` also rejects reservations. An unwithdrawn, reserved book therefore produces an improper receipt even if the graph is green. V1 records both locations, the failed obligation and a hold on acceptance.

This Phase 3 history preserves the public-import rule that governed its synthetic revisions. Under the [adopted first-profile rule](../adr/0003-core-check-adoption.md), a direct import of Catalog's lookup would block with DEP-01. The Loans bootstrap supplies that lookup to the factory.

I2 uses Catalog's public lookup and its title. Loans validates the receipt ID and Catalog validates its record before returning a successful response. E binds the worked mechanical evidence to I2 and its source tree. At V2 a separate reviewer traces refusal and successful response, verifies the correction and closes ordinary fan-in warning W1. One module, `api/loans.ts`, imports Catalog against the fixture warning threshold of zero. This allowed reader leaves eligibility and the public guarantee with the approved owners. A changed owner or promise would return to the maintainer. The accept gate now returns 0, making the submission ready for the maintainer. A records the maintainer's subsequent acceptance and cites V2.

## From acceptance to the next model

At A the accepted response includes the title, but `architecture/model.json` still lists only the receipt identifier. Archive must wait. S records both fields, the owning context, operation, reason and references to P, V2 and A. In the ownership-transfer example the same comparison is `prices: Loans → Catalog`. A model still naming Loans fails the sync condition even if the new owner's code, checks and conformance verdict are correct.

The integration supplies prompts with `rules.design` and advisory instructions with `operations.apply.guidance` and `operations.archive.guidance`. At each transition it invokes the corresponding Harness gate. A direct native Archive can succeed with complete OpenSpec artifacts even if the model is stale. CI checks the same change ID, submitted source and receipts at the final path. At X the change records a locator for S and the exact model path in `model-sync.json`. With this chain the archive gate can permit the native operation. At Z the original design and contract are in the dated archive directory, the canonical requirement is in `openspec/specs/receipt-response/spec.md`, and the project-owned records remain under `architecture/decisions/receipt-title/`.

| Diff after I2 | Can E still support the reviewed implementation? |
| --- | --- |
| Add V2 and the decision at A | Yes if source, approved inputs, lock, expected coverage and effective contract still match. Check validity of the new receipts separately. |
| Sync the accepted model at S | Compare the accepted model values to the approved and tested values. A policy binding touched by sync must have the same effective value used during the check. A stale owner or a new weakening holds Archive. |
| Relocate the change at Z | Resolve its stable ID and compare the archived obligation contents to D. Verify the canonical result and reachability of records. A path-only move preserves the matching evidence. |
| Edit implementation, an in-scope source root, tool lock, selected contract or effective policy | The recorded input identity is stale. Produce a new check, review the changed inputs and renew approval when an obligation changes. Moving the accepted base also requires fresh evidence. |

The exercise checks the Git ancestry, the actual code tree from I2 through Z, the stale pre-sync model at A, the canonical requirement against the original delta and retrieval of versioned records after relocation. Starting in the dated archive directory, read `model-sync.json`, resolve its commit and path, then follow that model's approval, verdict and acceptance references. This still retrieves the right model after another feature changes it at HEAD. The following locators can be verified in the retained repository. Replace the labels with the full IDs printed by the exercise.

| Object | Git locator |
| --- | --- |
| Approved design and selected response | `D:openspec/changes/receipt-title/design.md` and `D:openspec/changes/receipt-title/contract.json` |
| Decision and conformance | `P:architecture/decisions/receipt-title/approval.json` and `V2:architecture/decisions/receipt-title/verdict.json` |
| Acceptance and synced model | `A:architecture/decisions/receipt-title/acceptance.json` and `S:architecture/model.json` |
| Forward reference from the archived change | `Z:openspec/changes/archive/<archive-date>-receipt-title/model-sync.json` points to `S:architecture/model.json`. |
| Archived feature | `Z:openspec/changes/archive/<archive-date>-receipt-title/` |

A reviewer can use `git show <revision>:<path>` for any file and `git merge-base --is-ancestor <earlier> <later>` for recorded order. These checks show the contents of the retained history. Off-branch work and identity control remain outside that evidence.
