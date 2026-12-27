# Stage 3 · verification for independent review

[Reproduction instructions](../discovery/README.md) · [Replay script](../replay-discovery) · [Captured report](discovery.json) · [Report checks](../controls/reference.mjs)

The [decision to start](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/02-observation.md) is recorded at c4a25cdea574c2d62e6c3edd9bd360f37d90a6bf. The [approved design](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/approval.md) is deba49d439b592a3b0f430fac6e9869105495e49. The implementation under test is 2bae24549c20ac59e34ee642ccbc7bc1f3386b92. Use the following commands from a full checkout for the implementation diff and the complete handoff diff.

```bash
git diff c4a25cdea574c2d62e6c3edd9bd360f37d90a6bf 2bae24549c20ac59e34ee642ccbc7bc1f3386b92
git diff c4a25cdea574c2d62e6c3edd9bd360f37d90a6bf HEAD
```

The initial selector looked up the first-loan commit inside the target project. This made an unrelated root lose even its static inventory. The installer now derives the fixture digests from the trusted Harness history. The [independent-root control](../controls/independent.mjs) verifies absence of the reference Git object and discovers a different application, keeping unsupported obligations incomplete. Generalizing live qualification beyond the first loan requires new operation fixtures and reviewed bindings.

## Clean installation and observed results

The default profiles/python/replay-discovery command ran from a full checkout and created a new local clone of the implementation. The separate Node matrix started from a clean historical checkout. The replay script collects these steps for review. The toolchain used Git 2.54.0, Node 24.18.0, npm 11.16.0, uv 0.10.2, CPython 3.14.3, FastAPI 0.168.5, asyncpg 0.32.0, Dbmate 2.32.0, psql 18.3, Grimp 3.17, Ruff 0.17.8, Hey API 0.99.0, TypeScript 5.9.3 and OpenSpec 2.2.0. An initial offline install lacked Ruff registry metadata. A hashed install with PyPI access resolved the metadata. The subsequent clean offline installation installed 15 application dependencies, two analyzer wheels and 52 npm packages for the separate consumer.

| Repeatable check | Observed result |
| --- | --- |
| [Onboarding](../controls/onboard.mjs) | A dirty local bootstrap file had no effect. Full committed trees differed and HTTP returned 201. Missing adoption and incomplete readiness gave exit 2 without violations. Candidate settings and adoption produced two GOV-01 blockers with exit 2. A symbolic head gave 2. |
| [Independent root](../controls/independent.mjs) | Empty root and extra package incomplete. GET /sales and its alias discovered under counter. The framework violation in the domain survived missing live evidence. Self-authored adoption had no authority. |
| [Boundaries](../controls/graph.mjs) | Both type guard syntaxes and an aliased public re-export resolved. Rebound guards, runtime imports, private entries, adapter re-export, direction, sibling wiring, container access and commit blocked. Unknown dispatch produced gaps. A known commit through reflection retained its finding. Both authorized type directions still formed a cycle. |
| [Handler swap](../controls/swapped.mjs) | The declared first-loan handler ran and HTTP returned 201. The registered replacement remained unexercised. A registration mismatch and a gap survived together at exit 2. |
| [Budget controls](../controls/graph.mjs) | Two symbols, one imported context, 36 C901 measurements including the fixture function. The domain decision measured 4. On that one context the warning returned 0 and required a reasoned independent disposition. Missing or stale hard authorization returned 2. An exact synthetic hard binding returned 1. |
| [Route controls](../controls/contracts.mjs) | POST /hidden in normal and GET /preview in preview were both unauthorized and unexercised. The hidden write retained the lending owner. The unsupported preview schema added a third gap. |
| [Consumer controls](../controls/contracts.mjs) | Both variants exercised the Python HTTP client and compiled TypeScript caller. Adding a response field made the SDK stale with compiler exit 0. Removing issued_at lost an unused guarantee with compiler exit 0. Removing reader broke the actual TypeScript call with compiler exit 1. All retained HTTP 201. |
| [Stage 2 regression](../README.md) | Seven normalized fixture rows matched. Worker mutation and missing Python returned 2. All 360 + 468 + 116 + 148 omission and substitution assertions passed. |
| Static checks | Ruff isolated lint and format passed on five workers. OpenSpec strict validation passed 13/13. The clone stayed clean and git diff --check passed. |

The [original v1 report](discovery.json) has SHA-256 64358bb45ef9f3de914e872b7d10808131ce1929542bab402b26c85f8402495a. It covers dce6db45d26f9a5002d1888c6011805fdf2b3a87 through 03dbec6d50585a8bd01f811608983baa84efd5de. Both trees yielded 26 symbol edges and 35 measured functions. The diff shows the changed shared PostgreSQL file and call sites. Each tree had two independently started configurations and two HTTP calls per configuration. Each pinned TypeScript call recovered the same receipt ID as the corresponding first request. The [validator](../controls/reference.mjs) checks raw hashes, eight head links and the incomplete verdict. A fresh run has new execution identities and timestamps.

## Scope

The CLI reports incomplete readiness throughout stage 3. The reducer fixtures exercise warning and violation semantics without making project decisions. The two configurations and the pinned SDK are rehearsal inputs. No project has adopted them. Composition uses the installed runtime and a restricted offline URL. Live probes exercise the synthetic first loan on a disposable PostgreSQL 18.7 SSH engine with Docker 29.10.2 on x86_64. No local Docker run or native database server was used in this stage. The HTTP checks establish dispatch and contract evidence only. SQL ownership, migration history, transaction proofs, CI and project adoption remain outside this stage. Independent review and acceptance are pending.

## Independent findings and corrected evidence

The independent review of 99a6d54ff7e6908ae5db1a755e6aa795e0227693 found two missed violations behind successful HTTP 201 responses. Both tasks were reopened and replayed. This record supplies the corrections for a new independent assessment.

- At cb59dff117feba38704e38d1d92bd0381be7cd6a the [access analysis](../discovery/access.py) follows qualified attributes and simple assignments to the original re-export. The [live bypass](../controls/bypass.mjs) calls the private route and unit-of-work adapters through a module alias. Both adapters block even though FastAPI and the real caller return 201. Static controls also cover package imports, a second alias, a public assignment and a direct public factory. A dictionary container followed by an assigned commit callable yields two violations and unresolved lookup evidence. A registry lookup assigned to a local leaves a dispatch gap. Direct injection passes.
- At affbed6fc62bf16b2f2b4cf383ce4690e5a04cf5 the [contract check](../discovery/contracts.mjs) compares scalar types and formats on both HTTP responses. A fetch observer captures the response before SDK projection without adding an application dependency on unused fields. The [wire controls](../controls/wire.mjs) preserve schema, SDK freshness, successful compilation and HTTP 201. A null copy ID and numeric issuance time produce four blockers across two configurations. An invalid calendar date with the correct string type produces two. Leap-second uncertainty is a gap.
- A follow-up review of affbed6fc62bf16b2f2b4cf383ce4690e5a04cf5 confirmed the original corrections and identified a remaining alias bypass and a business dictionary false positive. At 2bae24549c20ac59e34ee642ccbc7bc1f3386b92 the resolver follows assignments across qualified module prefixes and marks unknown origins incomplete. The [live controls](../controls/qualified.mjs) exercise the real public factory and a business dictionary view with no finding or added gap. A second committed tree exports provide = pg.unit_of_work. Both clients still receive 201 in both configurations and the private adapter blocks. The [static controls](../controls/graph.mjs) also cover a two-hop alias, an unknown provider, request scope access and ordinary dictionary reads. The complete default replay exited 0 from a clean clone. The fresh report's stable fields matched the previous capture before updating the stored report.

## Node compatibility evidence

The historical run at 9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4 passed 67 of 68 tests with zero skips or cancellations. Test 44, [SQL dispatch before the callback](../../greenfield/test/transactions-review/order.test.mjs#L390), reached the unchanged 300000 ms worker limit. The matrix exited 2 before the candidate suite. This stage has no new complete two-sided matrix result. The [previous 68/68 comparison](../compatibility.md) remains separate. The optional full replay preserves those limits.

The isolated retry selected exactly the failed test by its anchored name in the original historical checkout. The original test and its 300000 ms timeout were unchanged. The retry passed 1/1, zero skipped or cancelled, with test duration 170027.863875 ms and total duration 171591.685959 ms. The cause of the original timeout was not established. Both runs used the [stage 2 SSH transport](../remote-docker.mjs) for isolated volumes and synthetic inputs. The matrix, retry and Python runs each reported no remaining containers or volumes under their own run labels.

The following checks compare the executed source inputs with the historical kit and the complete greenfield directory with the stage 3 starting point. Both diffs were empty. The historical release also contains a different version of transitions/literal-review-controls.mjs outside this matrix. That change predates stage 3 at 1df40a3866d66108b397069d35350339a2fe2495.

```bash
git diff --exit-code 9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4 HEAD -- bin src package.json npm-shrinkwrap.json profiles/greenfield/{start,toolchain,test,transitions/fixture/order,transitions/shared-review-release.json} examples/library-history/library.bundle scripts/history.mjs
git diff --exit-code c4a25cdea574c2d62e6c3edd9bd360f37d90a6bf HEAD -- profiles/greenfield profiles/python/{node-matrix,remote-docker.mjs,node-summary.mjs} src package.json npm-shrinkwrap.json examples
```

The [isolated retry script](../retry-order) compares the installed files with cmp before selecting exactly the failed test. The historical matrix installation and the clean corrected installation matched byte for byte.

| Compared file | SHA-256 |
| --- | --- |
| runner.json | 48e8a303603b02a43bbeedcd820120a67c33a5708ac8d7f3dd7a759d4783b2ae |
| toolchain.json | 279afe446529cd6746ed30850468d2a2d21148db26e0d16587a00119f294d1ef |
| architecture-harness-0.4.2.tgz | af1d26915ec8e0a240746d298a0273a4fc9a9185434d77b6cebe05a6c85dff9c |
| architecture-harness-greenfield-tools-0.4.2.tgz | 3c81bcbc20ae1faee713f1a7ecaec0a416fb85c8a25f6e5a4e7897004fbfa808 |
