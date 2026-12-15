# Independent design review

**Verdict:** conforms for `873ac53c06b46aa427cfa0d121f7cc697d7598de` against base `0c7eb78c107c5d962b25bb67f2ce2f40631f49db`. The reviewer found no outstanding material design issue. This verdict covers the proposed behavior and baseline reproductions.

The reviewer ran both [public reproductions](evidence/README.md) using the installed 0.4.1 release, producer `46c8d4c`, and fresh PostgreSQL 18.7 containers. The two outputs matched the committed bytes. The parent-lock report has SHA-256 `9ad7e1bb4935bfd78508abfa23ea4b2024066ac8a1681071bfb7d4b1fe7475d3` and the shared-review report has SHA-256 `4715099f52d8ad57f9b5622eceba2d96cdef8dbc12775a3115394378d577b3cb`. Each independent SQL replay covered 31 observations. The underlying application checks succeeded. The existing lifecycle comparator rejected the cross-revision pair. The reviewer also verified the scoped diff and all 13 strict OpenSpec validations.

Review established three acceptance boundaries. First, two commands sharing SQL and one ACL must prove their own serialization, including the case with a reader and no claim. Second, a separately bound read-only observation must cover the full parent row, including non-key fields, without including the parent among business write targets. Third, version 2 provenance applies to its eligible protected plans. Each historical proof format retains its comparison, and the gate distinguishes a confirmed difference from missing evidence, including when both occur.

The implementation and release require their own qualification. The project's command outcomes, recovery keys and adoption remain project decisions.
