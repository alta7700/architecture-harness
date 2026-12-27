# Stage 3 independent review · Python discovery

**Verdict — conforms for tasks 3.1–3.4 at `1fedd47454ddd9a34dd58890fb7333ce52256b3b`.** I found no remaining blocker within the qualified stage 3 scope. I inspected the full 35-file diff from `c4a25cdea574c2d62e6c3edd9bd360f37d90a6bf`, checked the [approved design](../design.md) at `deba49d439b592a3b0f430fac6e9869105495e49`, the [Python requirements](../specs/greenfield-python-profile/spec.md), [verification requirements](../specs/architecture-verification/spec.md), [authorization](../approval.md) and [stage 2 decision](../decisions/02-observation.md). The design, proposal and requirement deltas match the approved revision. Only the four stage 3 checkboxes changed in the [task list](../tasks.md).

## Independent verification

From a clean full clone I ran [replay-discovery](../../../../../profiles/python/replay-discovery) without optional flags. Its own temporary full clone installed the pinned pair and discovery tools from the reviewed commit. The default replay exited 0. Ruff lint and format, archived reference validation, graph, inventory, stage 2 payload and installation controls, all 1,092 observation mutations, live groups and OpenSpec strict validation (13/13) passed. The replay left the checkout clean. The [runner](../../../../../profiles/python/with-discovery-db) used PostgreSQL 18.7 exclusively through the authorized remote SSH Docker engine. The suite, my additional case set and a separate live onboarding each confirmed zero residual run containers and volumes.

I ran the documented base-to-head onboarding with the new installed kit against a separate clone of the first-loan bundle. The [reference validator](../../../../../profiles/python/controls/reference.mjs) validated the archived SHA-256 and compared the fresh report with the [committed capture](../../../../../profiles/python/evidence/discovery.json). Stable inputs, proposed bindings, diff, required checks, contracts and verdict matched. Each report independently satisfied raw digest checks, eight head links and four live SDK calls across both snapshots. The independent capture retained its own execution ID and receipt timestamps.

| Task | Evidence |
| --- | --- |
| 3.1 | The independent repository exposed GET /sales without the example history. Empty and extra-root inventories stayed incomplete. The committed first loan returned 201 with exactly the two expected gaps for discovery-only qualification and missing independent adoption. Candidate settings and adoption changes retained two GOV-01 blockers at exit 2. |
| 3.2 | Grimp and AST retained aliases, direction and both guarded edges of a cycle. Sibling wiring and presentation commit controls blocked. With an HTTP 201 and the original handler invoked, the swapped registration retained a mismatch and the unexercised active binding stayed incomplete. |
| 3.3 | The installed reducer counted one distinct context across two symbols and 36 C901 measurements in the expanded fixture. The same excess produced a visible warning with review tied to the digest, incomplete coverage for absent or stale authority, and a blocker for an exact synthetic hard binding. The reference has 35 measured functions per tree. |
| 3.4 | Both configurations preserved separate composition, schema export, registrations, HTTP and trace evidence. Hidden write and preview-only route controls retained missing invocations. Stale generation and removal of an unused guarantee produced findings with a compiling caller. Removal of a used guarantee broke the real call. |

## Reopened findings and independent controls

My reviews of `99a6d54ff7e6908ae5db1a755e6aa795e0227693` and `affbed6fc62bf16b2f2b4cf383ce4690e5a04cf5` required changes. I checked the final [export and dispatch analysis](../../../../../profiles/python/discovery/access.py), [wire checks](../../../../../profiles/python/discovery/contracts.mjs) and the [corrected evidence](../../../../../profiles/python/evidence/discovery.md). The installed implementation matches the workers at `2bae24549c20ac59e34ee642ccbc7bc1f3386b92`. I repeated the following mutations on isolated synthetic commits and worker snapshots.

- Accessing route and transaction adapters through a module alias still served 201 and now produced two DEP-01 blockers. Both package import forms and an additional alias resolved the adapter. A qualified public assignment of the infrastructure factory yielded one DEP-01 blocker. A longer chain crossing a second module alias also blocked. The public HTTP factory remained usable.
- I exercised a presentation helper that reads the state field of a local dictionary literal. The endpoint returned 201, with zero findings and zero extra gaps. A borrowed commit callable and request-scope container lookups still blocked. A registry lookup assigned to a local callable retained an unresolved dispatch.
- With a fresh SDK and HTTP 201, a null copy identifier and numeric issuance time produced four EVD-01 blockers across the two configurations. I separately returned a valid receipt to the direct HTTP probe and a February 30 timestamp only to the generated caller. Both calls succeeded with 201. The wire observer caught the malformed caller response in each configuration.

## Limits

This decision covers discovery for the [documented layout and first-loan live fixture](../../../../../profiles/python/discovery/README.md). General live qualification of unrelated services, arbitrary dynamic Python, SQL and transaction attribution, CI and project adoption remain outside this verdict. The warning and hard-budget controls exercise synthetic authority. Stage 3 discovery intentionally keeps readiness incomplete.

Both documented source comparisons in the [Node evidence](../../../../../profiles/python/evidence/discovery.md) were empty. I independently matched all four recorded SHA-256 values against the freshly installed manifests and archives. The historical run reported 67/68 and a timeout. The isolated retry reported 1/1 with the original limit. The cause remains unresolved. My independent replay covered the default command only. The prior two-sided qualification remains stage 2 evidence.

This is an independent technical verdict. Stage acceptance remains a separate decision.
