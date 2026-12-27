# Independent review · Python library brief v1

**Verdict — conforms for project owner review.** No blocking finding in L1–L5 v1. Task 1.1 remains open pending the owner's reasoned decision on the exact project revision after this review is recorded. No application code is authorized by this verdict.

## Revisions and scope

- Harness design `deba49d439b592a3b0f430fac6e9869105495e49`, review and authorization through `abeedcc52db5c0c9631560b8c2523f94b9b67f46`.
- Harness example `8d346959f07897d5934c59abc9036bce55378261` against `abeedcc52db5c0c9631560b8c2523f94b9b67f46`.
- Independent library `dev` from `269a372f5cd876d06d53ee29dc348d15bec329ee` to `6744c7a27ea34adfc6f5db8120df0b3e5ec555f5`.

Reviewed both patches against the pinned starter, design §§1–3, Python and PostgreSQL scenarios and tasks 1.1–1.8.

## Findings

- L1–L2 bind the actor to authentication and the lending decision to protected rights and availability. The fresh statement after locking the copy matters when a competitor has just committed. One transaction persists the loan, receipt-bearing attempt and event before 201. Refusal leaves no staged effect. A queued reservation would delay the promised decision.
- L3–L4 distinguish database acknowledgement loss, HTTP transport loss, late commit and definitive rollback. Reader, operation and input constrain replay. An empty read cannot free a pending key. A late commit preserves the original receipt and rollback permits a fresh decision.
- L5 requires tracing the domain rule into the HTTP handler, proving both lock orders and observing durable effects independently. The agent entry explicitly requires review of a passing repository-only negative control. Catalog display runs outside issuance. Listing and adoption remain in stage 5 and return needs separate authorization in stage 6.
- The root contains only the one-sentence outcome. The second commit contains only the brief and `AGENTS.md`. No implementation, invented bindings or project approval appears in the history.

## Independent replay

Ran `git diff --check abeedcc..8d34695` and both Bash blocks in `examples/python-library-history/README.md` from a clean detached Harness checkout with Git 2.54.0, Node 24.18.0 and npm 11.16.0 using a disposable offline cache. SHA-256, `git bundle verify`, `git bundle list-heads`, `git clone -b dev`, `git fsck --full --strict --no-reflogs`, history, tree, patch and both `cmp` checks passed. The pinned 0.4.2 `onboard` control returned exit 2 with exactly `Missing regular committed file: package.json` on the first revision.

**Residual risk.** Sequential requests or an unrelated wait could mimic a correct race. Implementation review must verify actual blockers and rows in both orders, and bind each recovered receipt to its own attempt. Python execution, database behavior and stage 1 acceptance remain unverified.
