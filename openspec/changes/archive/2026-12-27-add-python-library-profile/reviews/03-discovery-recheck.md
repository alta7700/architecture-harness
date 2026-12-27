# Stage 3 independent recheck · changes required

At `affbed6fc62bf16b2f2b4cf383ce4690e5a04cf5`, I reviewed the graph changes at `cb59dff117feba38704e38d1d92bd0381be7cd6a` and the receipt changes against the original findings on `99a6d54ff7e6908ae5db1a755e6aa795e0227693`. The original failures now block. Two new counterexamples still affect task 3.2.

## Remaining issues

1. A public module can still export an infrastructure function through a qualified assignment. Append `from .infrastructure import postgres as pg` and `provide = pg.unit_of_work` to `src/library/modules/lending/public.py`. Import `provide` alongside `http_api` in `src/library/app/bootstrap/server.py` and add `def wire(pool): return provide(pool)`. The installed checker saw 201 and zero findings. It reported only absent adoption and the standard discovery qualification gap. The [origin traversal](../../../../../profiles/python/discovery/access.py) follows a bare symbol through an assignment but treats the dotted expression as a single local name. Follow the root binding and member, retaining a gap for an unsupported public assignment. Direct access to `api.http_api` should remain usable.
2. In a presentation file, a plain local mapping can trigger a hard container violation. Add a function containing `row = {"state": "active"}` and `return row["state"]`. The installed worker returned `presentation access to state` and `unresolved container lookup state`. A field on a local business value does not prove an adapter access. Distinguish a proven local literal from the container control and retain an unresolved gap when the origin is genuinely uncertain.

## Replay and independent mutations

- A second clean full clone produced a fresh installed pair, Grimp/AST workers and SDK. Ruff check and format, the installed graph and independent project controls, all eight live groups, strict OpenSpec validation (13/13), Git whitespace and clean status passed. This recheck excluded the historical Node matrix. Two disposable PostgreSQL 18.7 rehearsals used the designated remote SSH Docker context and verified container and volume cleanup.
- Qualified module imports, parent imports, a second alias and a direct re-export now report the private adapter. The original live bootstrap bypass returned 201 with two DEP-01 findings. Dictionary-based container access and local registry dispatch now retain gaps. A clean public factory call had zero issues and zero gaps.
- The original HTTP mutation returned 201 and four EVD-01 findings. A malformed date produced two. My separate control supplied a valid date to the reference request and February 30 only to the live generated caller by testing the user-agent header. Both returned 201. The caller-specific response produced an invalid date-time blocker in each configuration. Normal, hidden, stale, lost-unused-field and broken-caller controls retained their earlier outcomes.

The temporary projects had independent commits. This review gives no adoption or release authority.
