# Stage 5 · conformance of the adopted library

**Conforms for 5.1–5.6 on `157c2ab780db93d9171b2457b9e9559cbb7b5889`.** I reviewed the full stage from `b706a47c43a71f1529133c962c4105ffa8828ce7` as coordinating reviewer, independent of the stage author. The [original access finding](05-initial.md) and [corrected chain review](05-pre-adoption.md) cover the implementation through `6623df3edf6f2cf79fe390c92e9d8a9050427e96`. I checked the subsequent changes against the [delegated project decision](../decisions/05-project-base.md), the approved [design](../design.md) and the [remaining task](../tasks.md). The earlier technical verdict and external decision records in that range are provenance, not a new review of my own decisions.

## Project and replay

I restored the [adopted history](../../../../../examples/python-library-history/adopted.md) in a separate directory, ran strict Git fsck, and compared the code, migrations, settings, intent, bindings and pin with their approved revisions. `a86c8b0d30cea5c32fb3f8844fcd31b238781f27` adds only the project adoption record to `24bc4313a6d895fd1e3d16bb93da0601b033fad2`. That record quotes the correct digests, separate roles and decision. Its hard limit list is empty. No return operation or approval is present.

In another clean clone of the final stage commit I ran `profiles/python/adoption/replay stored`. The [replay](../../../../../profiles/python/adoption/replay) exited 0, checked the 14 recorded hashes and both bundles, restored the project inputs, installed `021c44eaeda768ea44242cc027516cf0379c2215` from offline caches and reproduced the joins, summary and comparison. All six execution IDs and six database cluster IDs were distinct. The [records](../../../../../profiles/python/evidence/adopted.md) and installed verifier agree.

- Local and Git receive on the adopted SHA both yielded architecture 0, application 0, join 0.
- The synthetic child produced architecture 0, application 1, join 1. The separate status query for the base remained 0.
- Missing covered input with a recomputed digest and the pair from different revisions each yielded 2.

I also verified the stage diff for whitespace, the unchanged installed paths after authorization and the clean clone after replay. Strict OpenSpec validation passed all 13 items. The author ran live trials. I repeated the checks on their retained observations and inspected the controller and project histories. The supported CI here is a local Git receive hook on macOS arm64. Independent environment execution and the exact-candidate Node comparison remain for stage 7. Stage acceptance and the next project's design are separate decisions.
