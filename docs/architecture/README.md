# Harness architecture

A maintainer approves the owner, operation and public guarantees for a feature. A reviewer needs to trace that decision to specific code and evidence. The architecture connects the two through Git revisions, a deterministic check report and a separate human conformance verdict. The [Constitution](../constitution/README.md) defines the rules and who can change them.

## Who calls whom

| Component | Owns | Dependency boundary |
| --- | --- | --- |
| CLI driver | Resolve Git objects, verify pins, stage read-only inputs, invoke adapters and render JSON or a human summary. | Calls core and profile adapters. Supplies Git, filesystem and process access. |
| Core | Resolve approved rule bindings, inventory expected checks independently of adapter output, compare evidence and decide a check or gate. | Consumes versioned values. Its interfaces have no knowledge of a particular analyzer, OpenSpec directory, coding agent or CI provider. |
| Reference profile | Recognize workspace evidence, map TS modules and public entries, enumerate write-capable paths, derive contracts and invoke pinned tools. | Implements the core's input/result contracts. Project-specific owners and allowed operations come from reviewed project bindings. |
| OpenSpec integration | Map one functional change, its design, decisions and architecture delta to a change ID and transition request. | Calls the same driver and core. Native OpenSpec owns artifact preparation, spec sync and archival. |
| Project and reviewers | Own domain bindings, policy amendments, approval, warning dispositions and conformance. | Supply Git records. The implementing agent may propose or run a check. Only the maintainer adopts policy or accepts a feature. |

The adopted TypeScript package contains the CLI driver, core and graph/budget adapter. Phase 5 adds greenfield onboarding, ownership and contract adapters and a full OpenSpec cycle. Missing applicable adapters yield incomplete verification.

## One check on a laptop and in CI

Suppose a reviewer receives a CI report for the target branch at B and feature head at I. The driver accepts two **full Git commit IDs**. The `check` command is implemented. The `policy` and `gate` commands below describe the planned interface. In a project checkout, CI takes the base from the accepted target branch and the head from the submitted revision. A local reproduction uses those exact IDs from the report. Resolving a moving branch name again could change the result.

```sh
architecture-harness check --base "$accepted_sha" --head "$candidate_sha" --change receipt-title --format json
architecture-harness policy --base "$accepted_sha" --head "$candidate_sha"
architecture-harness gate apply --change receipt-title --base "$accepted_sha" --head "$checkpoint_sha"
```

1. On either machine, the driver reads B's approved policy and compares the candidate inputs at I. It verifies the tool and profile pins against the approved lock, then sends approved policy deltas and I's source inventory to the core. Local uncommitted edits are outside those two commits.
2. The core asks for all applicable capabilities. Each adapter receives its required scope and returns coverage, findings and raw tool evidence. The core matches reports to the inventory. For instance, a forbidden dependency in a JSON report still blocks when its tool exits zero.
3. The driver writes a single versioned report to stdout, diagnostics to stderr, and exits 0 (complete, no blocking findings), 1 (complete, confirmed violation), or 2 (incomplete). Exit 2 retains any confirmed findings. Ordering by rule, scope and location makes local and CI results comparable. Run again if the accepted base moves.
4. The optional change ID selects scoped decisions and exceptions. An omitted ID grants no change-specific approval. When a required decision cannot be resolved the result is incomplete. A successful mechanical check leaves semantic conformance and warning disposition to the reviewer.

`policy` shows sources, effective values and proposed differences. The three `gate` transitions are `apply`, `accept` (ready to seek the owner's decision) and `archive`. They report a satisfied condition (0), an adverse decision (1), or missing/stale evidence (2). The caller performs the transition. Shared credentials make these records auditable but do not authenticate the people behind them.

For a feature involving several owners, the designing agent recommends an interaction and local commit boundaries. The brief explains when a response is due, when an intermediate state is tolerable and how the owners recover a partially completed operation. These questions bind the business promise to an observable outcome before implementation. [Accepted interaction guidance](module-interactions.md)

## Worked records

- [Choosing an interaction between modules](module-interactions.md) follows a checkout through reservation, order commit and recovery, and contrasts it with payment delivery and two-phase commit.

- [Policy adoption and upgrade](policy.md) shows who owns each binding and what a version change does to it.
- [Verification](verification.md) derives the build verdicts for graph, write and contract cases.
- [Feature lifecycle](lifecycle.md) follows a decision through an implementation correction, acceptance and model sync. Its disposable Git exercise produces explicit commit IDs for local and CI examples.

The Harness now uses its adopted runner for graph and budget checks. The first business profile permits fully erased public-type imports and wires runtime calls through consumer-specific bootstrap files. The [adoption decision](../adr/0003-core-check-adoption.md) records the source revision, boundaries and rationale. Phase 5 adds the first complete project profile. The maintainer chooses when the later comparative benchmark begins.
