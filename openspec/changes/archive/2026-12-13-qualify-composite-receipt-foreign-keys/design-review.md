# Independent design review

The PostgreSQL reviewer approved design `289080c3114c803d481d1573ae8b231f14889658` against base `e5145bb234b2ac643e21a7522128ff7bff535235`. On PostgreSQL 18.7 they reproduced both null modes and the positional mapping using the existing catalog. Disabling checks on one referencing table left the constraint marked enforced and the parent actions enabled. A same-named foreign key on a different table retained all four triggers. The reviewer asked for these cases in implementation verification and found no design blockers.

The maintainer explicitly authorized completing this particular incoming request through OpenSpec and delivery without intermediate approvals. This is the design covered by that direction. Each consumer makes its own adoption decision.
