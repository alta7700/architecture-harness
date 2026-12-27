# Stage 3 independent review · changes required

I inspected approved design `deba49d439b592a3b0f430fac6e9869105495e49` (especially decisions 2 and 4), its Python and architecture-verification deltas, the approval and stage 1/2 decisions and the actual diff from `c4a25cdea574c2d62e6c3edd9bd360f37d90a6bf` through `99a6d54ff7e6908ae5db1a755e6aa795e0227693`. This review concerns [tasks 3.1–3.4](../tasks.md). Two independent mutations defeat distinct required checks. Keep stage 3 open.

## Findings

1. **3.2 · qualified aliases bypass private adapter checks.** In the bundled library, add `import library.modules.lending.public as api` to `src/library/app/bootstrap/server.py` and replace `app.include_router(http_api(pool))` with `app.include_router(api.routes(api.lending(api.unit_of_work(pool))))`. The bootstrap now reaches both adapters directly through imported module attributes. The [re-export check](../../../../../profiles/python/discovery/graph.py) at lines 349–377 follows a named symbol only. The request still returned 201 with the original application handler registered and exercised. The graph had no issue and no gap. The same blind spot occurs with `from library.modules.lending import public as api`. Resolve qualified attributes through the same re-export check, and preserve a gap for unresolved required dispatch. Keep ordinary factory calls usable.
2. **3.4 · an invalid wire receipt retains a clean contract verdict.** In `src/library/modules/lending/presentation/http.py`, replace the successful `return result` with the two statements below. FastAPI still advertises the pinned response model and the pinned client typechecks. The real 201 response includes null in a required string and an integer in a required date-time string. [Contract verification](../../../../../profiles/python/discovery/contracts.mjs) checks field presence and the caller returns only two fields. Validate the supported scalar types and formats on the actual response before reporting coverage. A successful compilation cannot establish a response guarantee.

```python
from fastapi.responses import JSONResponse
return JSONResponse(
    {"loan_id": result.loan_id, "reader": result.reader, "copy_id": None, "issued_at": 42},
    status_code=201,
)
```

For each case I started from the pristine bundle, committed a separate child and invoked the installed checker against the original base with isolated live databases. The reports had zero blocking findings across all three adapters and just the two expected gaps for absent adoption and discovery-only readiness. The exit was 2 throughout. The defect is missing evidence of a specific violation within an incomplete discovery report.

## Independent replay

- A full clean clone supplied both installers. The replay used a temporary npm cache, Node 24.18.0, Python 3.14.3, Grimp 3.17 and Ruff 0.17.8. I ran Ruff lint/format, graph, independent onboarding, fixture diff, installation controls, review-controls and the live HTTP groups. PostgreSQL 18.7 ran on the designated remote SSH engine. Both isolated runs reported no remaining containers or volumes. Git diff whitespace, clean status and strict OpenSpec validation (13/13) passed. The historical Node matrix belongs to the separate implementation replay.
- **3.1** The independent counter service exposed GET /sales with unrelated Git history and retained its direction finding. Empty and unadopted projects were incomplete. Candidate self-approval retained two blockers. Actual source came from committed trees.
- **3.2** The supplied alias, guarded cycle, direction, sibling wiring, container-to-commit and swapped binding controls passed. A 201 with the original handler invoked and the active replacement unexercised retained its blocker and gap. I also reproduced a relative module cycle and a commit method assigned to a local. Extra conditional selection of an async handler produced an unresolved dispatch in both exercised and unexercised alternative cases. A synchronous subscript lookup assigned to a local callable before invocation escaped static diagnostics. Guard unsupported dispatch forms explicitly.
- **3.3** The reducer separated 36 function measurements from one distinct target. Warning disposition, missing or stale authority and exact hard approval behaved as expected on the synthetic policy.
- **3.4** Configuration-only, hidden-write and missing-call controls passed under both settings. Stale client and removal of a field unused by the real caller remained visible with successful TypeScript compilation. Removing a used field failed typechecking too.

This assessment covers the qualified first-loan fixture, the exercised discovery subset and the isolated counter inventory. Later PostgreSQL ownership, project adoption, hosted CI and release qualification remain outside this review.
