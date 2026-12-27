# Stage 5 · review of the initial adoption proposal

The coordinating reviewer requested changes at Harness `5ee49e04d8b94d652a3b3cd31a395b39c492e024`. The application author and the reviewer worked in separate sessions and checkouts. The separate review agent did not issue a verdict. These are the coordinator's findings.

The [service](../../../../../examples/python-library-history/service.bundle) at `f8dfb70accd1dc90708470db7a7e7e224ac5ab92` recorded eleven SQL sites. Only `Repository.record_event` references `lending.outbox`. It inserts the keyed issuance event. The application has no requirement to read the event table under L1–L5. The independent observer reads all three persisted effects through its own connection.

The initial settings at `44e907cb640a7643f601af28d9247167235958ce` proposed both READ and INSERT for issuance on this table. This would authorize an additional query at the operation access check. The trial expectations in producer `8e1c83fc00c70b44779801ec9496f5d9bf57cdde` had the same excess. Withhold adoption of the settings and pin `44ffc8931dbc43a02947bb46c8e1250d5a532d19`. Retain the observer's coverage and test an extra command read independently.

I restored the service and settings histories, ran Git fsck, installed the producer in a separate checkout, ran [verify-stored](../../../../../profiles/python/baseline/verify-stored), checked the four proposal digests and repeated the 13 read trials and seven projection controls for each service report. The three pre-adoption joins had the expected single missing decision. These successes do not grant the extra read. Retrieve the initial packet at the Harness revision above.
