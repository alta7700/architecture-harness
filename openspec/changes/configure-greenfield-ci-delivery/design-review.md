# Independent design review

**Verdict.** Ready for maintainer design approval at `06bae83ca50b8bac9c36a855b5868131c81f64fe`. Base `90fe9c6d8ff6a8b0c9be80d5bc8b7099f6b72eda`. Reviewer `startup_review` inspected the diff, the existing checker and both specs on 2026-12-04.

The first review requested changes at `7c9b278`. Two individually green features can violate a public contract when assembled. The revised design requires explicit adoption of a composition verifier and a failing example on the exact combined tree. A rollout with a lost acknowledgement can also write after an operator abandons it. Switching modes now requires the old operation to finish or lose the ability to write, followed by observation of a healthy version.

The reviewer also checked that one advance authorization binds atomically to one eligible artifact and that retries for its digest are idempotent. Local and hosted Nx selection, full-suite fallback, independent Harness coverage, both release modes and their acceptance scenarios are coherent. Strict OpenSpec validation and whitespace checks passed. The maintainer's decision on this revision is pending.
