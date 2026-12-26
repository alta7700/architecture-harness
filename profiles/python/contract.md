# Stage 2.2 · installed backend observation contract v1

The opt-in adapter sits in the checker's python directory next to the unmodified Node 0.4.2 distribution. It calls that installation's core finish function. The capability is a bounded replay of the [stage 2.1 experiments](observation.md). No project profile is selected and this report cannot grant readiness or establish adoption.

## Trusted inputs

[The runner](adapter/replay.mjs) selects only packaged captures by name. Base and head are the same first-loan commit and tree because controls transform a disposable copy. The fixture name, derived source digest and original capture digest distinguish those copies. The policy records the hashes of the project brief and decision, the approved Harness design and the two required Lending.issue attempts. This is the experiment's plan. The runner binds the change, scopes, lock blob, tool digests, original run ID and fresh replay execution ID before invoking the worker. The stored inventory is an independent replay expectation. It grants no permissions.

## JSON contract

The v1 report retains the plan and the complete [worker payload](worker/payload.py) under evidence.backend. The envelope's version and the nested integer version are independently checked. The following fields are required for payload v1.

| Field | Meaning |
| --- | --- |
| binding | Exact copy of the runner's plan. originalSha256 hashes the original file bytes. rawSha256 hashes the actual JSON input using core canonicalization after any deliberate omission. inventorySha256 binds the complete expected witness inventory. |
| links | Array of obligation ID, stable operation, kind, origin, capture run and zero-based witness index. This trial requires source, execution and outcome per witness. Source requires source-frame, execution requires driver-and-server and outcome requires rollback-and-snapshot. Each has exactly one link per witness. Unknown properties, kinds and origins are incomplete. Registration is outside this probe. |
| adapter | Original submitted raw evidence and reconciled witnesses. Each witness names one obligation. Driver-specific locations, backend records and scoped task IDs stay here. IDs are local to the capture. |
| gaps, violations | Arrays of nonempty diagnostic strings. Missing coverage remains incomplete regardless of these arrays. |

[Reduction](adapter/report.mjs) rejects unknown versions, stale bindings, missing or ambiguous links, substitutions and partial inventories. The runner independently retains proved extra sessions even when payload decoding fails. With a trusted binding, every proved violation survives missing coverage. The v1 adapter field rawExit is zero for a completed data-producing invocation. The installed core computes the process exit from coverage, unresolved diagnostics and blocking findings. Exit 0 requires complete clean evidence, 1 means complete with violations and 2 means incomplete. Infrastructure failures are explicit gaps.

## Reproduce

With the adapter installed under CHECKER, run the following from the Harness root on Node 24.18.0. The suite substitutes origins and checks link completeness on both positive and violation runs. It also corrupts raw records, protected inputs and the witness inventory and checks two simultaneous findings with a gap.

```bash
node profiles/python/fixtures.mjs "$CHECKER" > "$CHECKER/observed.txt"
diff -u profiles/python/evidence/payload.txt "$CHECKER/observed.txt"
node "$CHECKER/python/replay.mjs" positive
```

[Recorded output](evidence/payload.txt) gives name, process exit, blocking count, file digest and canonical input digest. Positive, violation, missing, mixed and unsupported returned 0, 1, 2, 2 and 2 respectively. The mixed replay retained the same session violation. The live bypass capture returned 2 with the violation and the unmodified baseline returned 0.
