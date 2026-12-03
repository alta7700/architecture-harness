# ADR 0002 · Research acceptance and Constitution scope

**Accepted by the maintainer on 2026-12-01.** The accepted Research submission is [edc88d1](https://github.com/alta7700/architecture-harness/commit/edc88d1c1e5c94d8e367c66d00a791f24c678f77). Its [independent verdicts](../research/phase-1/review.md) and [decision brief](../research/phase-1/decision-brief.md) informed the decisions below. The maintainer authorized a separate Phase 2 proposal for review. Approval to implement that proposal is a later decision.

## Data ownership in new projects

Each dataset has one owning context. Other contexts can request an operation through the owner's public contract. CI must block a direct write by another context and any write for which it cannot determine the owner. A helper that selects its destination dynamically needs a verifiable set of permitted targets. Checking only one permitted argument leaves the other targets unverified.

The first profile may use a shared PostgreSQL role. Its guarantee is enforced in the build. Evidence includes a passing write by the owner and a prohibited write that makes CI fail. When ownership changes, the examples exercise both the new owner's write and the former owner's attempted direct write. A proposed direct write by the former owner must cause CI to reject the change. A confirmed foreign write in a new project must be fixed before acceptance. The import checker alone missed such a write in the [blinded trial](../research/phase-1/comparison/observations.md).

## Warnings, hard limits and exceptions

Complexity and coupling start as warnings in a greenfield project. An independent reviewer can close an ordinary warning with a recorded explanation. A choice that changes architecture or obligations goes to the maintainer. A hard limit already approved as a project standard blocks immediately. Promoting a warning threshold to a hard limit requires project evidence and the maintainer's approval.

Only the maintainer may grant an exception. Its default scope is one change. Any longer duration requires a separate maintainer decision, an accountable owner and a verifiable end condition. An exception cannot roll forward automatically or turn a foreign write into accepted greenfield debt. Detailed migration and exception-extension procedures will be considered when a real case arises.

## What design approval covers

Before Apply, an independent reviewer inspects the design and the maintainer approves the feature's specific obligations and their versions. The record identifies the data owner, operation boundary, public guarantees and the relevant parts of the design and contracts, including guarantees defined in another file. A change to an unrelated endpoint in the same file does not by itself invalidate approval.

An independent reviewer can confirm an editorial change by recording the exact diff and why the same outcomes remain permitted. A change in meaning, or doubt about equivalence, returns to the maintainer. For example, making a guaranteed response field optional permits a previously invalid response and requires a new decision.

## How the maintainer will judge the pilot

Bring known consequential questions into the brief. Discuss an issue discovered later when it comes up in review. There is no mandatory post-brief corner case or quiz. At equal defect detection, better understanding and control of the design before implementation is sufficient benefit for the maintainer. The short synthetic trial established equal recall in its two agent runs. It did not measure that human benefit.

Use the first tasks to improve the workflow through ordinary use. The four-decision benchmark starts only when the maintainer judges the system mature enough. At that signal, freeze the version and use two fresh pairs of comparable tasks, reversing the order of the ordinary-agent and Harness approaches in the second pair. The working target is up to ten minutes of maintainer participation per decision. Technical comparisons retain identical fixtures and conditions within a pair of tool runs. Benchmark results belong to later validation.
