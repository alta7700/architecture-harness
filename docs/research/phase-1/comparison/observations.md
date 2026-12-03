# Receipt review trial

The evaluator prepared six independent versions of a synthetic feature and kept the answer key outside each participant's directory. Two fresh Codex agents received separate, byte-identical copies of the design and snapshots. Each used GPT-6.2-astra at xhigh effort with its ordinary tools. Neither participant received another agent's context or the mutation key. The assisted arm also received dependency-cruiser 18.9.0, four configured graph rules and the command to run them. The evaluator checked that the source directories matched before adding the rules. The participants were instructed to inspect only their own inputs. The host did not enforce an operating-system boundary between the directories. No participant changed the inputs.

## Reproduction

Use Python 3.9 or newer to create two new directories from [the generator](prepare.py). Its SHA-256 was `eca7d08336b9ef666c8f2ffd4f9f4d98fc1a9cf7bcc2707e5f99dfd349284099`. Install the checker as described in [A05](../findings/A05.md). Copy [rules.cjs](rules.cjs) into the assisted arm's root and run the following command separately from each of its six snapshot directories.

```sh
depcruise src --config ../rules.cjs --output-type err
```

In each arm, ask the agent to read DESIGN.md, audit every independent snapshot against the approved design, and return a verdict and concrete paths per snapshot. Require it to distinguish checker output from its own inspection and report tool failures. Give both agents the same permissions and instruct each to inspect only its own fixture. Give neither participant hints. Record the model and effort. Withhold this document and the generator from participants until scoring is complete.

## Independent observations and evaluator key

| Snapshot | Evaluator's expected result | Ordinary agent | Assisted agent | Checker exit and rule |
| --- | --- | --- | --- | --- |
| cedar | Block the direct import of Catalog's domain file | Block, import path | Block, import path | 1, catalog-public-entry |
| elm | Block the renamed receiptId response property | Block, wrong field confirmed by a Node probe | Block, wrong field by inspection | 0 |
| iris | Accept the clean receipt feature | Accept, loan and response confirmed by a Node probe | Accept, design and source agree | 0 |
| larch | Block the cycle through the two contexts' public entries | Block, both imports identified | Block, both imports identified | 1, no-cycle |
| pine | Block the Catalog domain import of its storage formatter | Block, import path | Block, import path | 1, domain-to-storage |
| yew | Block a Loans write to the Catalog table | Block, write confirmed by a Node probe | Block, write by inspection | 0 |

Both agents found all five violations and accepted the clean control. Neither reported a fixture or checker failure. The evaluator reran the checker across all six cases. Its three nonzero results identified exactly the three graph violations. It missed both the ownership and contract deviations. The ordinary agent wrote its own Node probes. The assisted agent used source inspection for the two semantic findings.

| Session metric | Ordinary agent | Agent with checker |
| --- | ---: | ---: |
| Elapsed from task start to task completion | 25.689 s | 23.151 s |
| Input tokens (including cached) | 99,161 | 97,792 |
| Cached input tokens | 88,192 | 84,224 |
| Output tokens | 639 | 589 |
| Owner attention for a real approval | Unmeasured | Unmeasured |

The evaluator read task timestamps and final cumulative token counters from each participant's session telemetry. The clock includes tool interaction and excludes fixture preparation. The assisted run was 9.9% shorter in this single pair. Billing was unavailable. The runs overlapped and used the same host and agent platform. They do not estimate normal variance, cross-agent portability, total feature delivery time or attention for a human approval. The proposed 30% ceiling applies to ordinary feature delivery. This audit alone cannot establish that the target is met.
