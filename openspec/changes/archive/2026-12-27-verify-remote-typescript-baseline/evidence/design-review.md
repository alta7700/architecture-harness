# Independent design review

**Verdict** — Ready for a maintainer decision on `24d4552821b5017e54c540580d5b49d2152fe71f`. No material design finding remains open. This review grants no approval for Apply, consumer adoption or release.

I compared the complete diff from `544b69ee74e0d3e9a4424ac200dbab536c64f768` with the TypeScript profile, architecture verification and policy resolution requirements. I inspected the installed execution path, both worker families, setup, schema and application joins, and the delivery guard.

## Findings resolved during review

- A typed alias can hide a callable value without a cast. The virtual compiler also erases array entries to `{}` in the control. D3 now follows original values and the specific imported URL and schema constructors. The unresolved cases stay incomplete. D4 requires proof for the middleware body and both conditional branches. A bare handler name cannot establish coverage.
- Checking only a staged copy would miss bytes already lost to decoding. D2 anchors manifests at the original inputs and checks the daemon copy under the worker identity. D1 scopes image reuse to the two trusted processes in one invocation. Test partial staging, daemon changes, lost workers and failed cleanup before relying on the transport.
- The current join verifies receipts and revision bindings. It cannot certify every single-owner trace or contract field independently. The revised plan checks missing observations at their producer and compares raw results with the expected modes and task plan during qualification.
- I reproduced a comparison defect in 0.4.2. A second operation with an unsupported keyword erased a confirmed change from 8 to 9 in the first operation's `maxLength`. D5 now requires independent comparison by operation. Its mixed array control must preserve the bound violation and the gap with overall exit 2.

## Checks and limits

Git 2.54.0 `git diff --check` and OpenSpec 2.2.0 `openspec validate verify-remote-typescript-baseline --strict` passed. With Node 24.18.0 I verified both 0.4.2 archive digests and recomputed the installed fingerprints. I ran both snippets from `evidence/reproduction.md` against the existing installation. The first report matched SHA-256 `ae3a308a8ccead4ef415b6968eb43be8d4864e08a6546b606be9fb3af2927ba6`. The second reproduced all six unresolved-handle diagnostics.

I ran no Docker or network tests. The reported registry delay, remote staging, actual runtime behavior and independent installation of the proposed pair still require execution evidence. Delivery stays blocked under its current guard.
