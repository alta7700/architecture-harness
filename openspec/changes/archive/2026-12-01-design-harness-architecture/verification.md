# Phase 3 conformance and acceptance handoff

**Ready for maintainer acceptance.** On 2026-12-01 an independent implementation reviewer checked the [full delivery diff](https://github.com/alta7700/architecture-harness/compare/40dab509a9da72943262596730d7fb7c35afd27a...932316c412bb74a46ef22cf36e3925cca43e8e1d) against the approved design, eight requirements and all 22 scenarios. The [approval checkpoint](https://github.com/alta7700/architecture-harness/commit/ac80901e71968bf3fb80d0857ad6cb59d186105f) precedes implementation. The reviewed implementation is `932316c412bb74a46ef22cf36e3925cca43e8e1d`, with [architecture tree](https://github.com/alta7700/architecture-harness/tree/932316c412bb74a46ef22cf36e3925cca43e8e1d/docs/architecture) `c3d16c06eff96784e5b713c4a110d6d7a2cd6c22`. The final independent verdict reported no outstanding findings.

## Maintainer acceptance

On 2026-12-01 the maintainer accepted [Phase 3 at b409d3e](https://github.com/alta7700/architecture-harness/commit/b409d3e4e3c1b5c529252fb953b853fffbb9a2ad) following the independent verdict above. The [accepted architecture model](https://github.com/alta7700/architecture-harness/tree/b409d3e4e3c1b5c529252fb953b853fffbb9a2ad/docs/architecture) has Git tree ID `c3d16c06eff96784e5b713c4a110d6d7a2cd6c22`. The named change validation below reproduces the active submission at that commit. After archive, run `openspec validate --all --strict` to validate the canonical specifications.

## Findings closed before handoff

1. The first receipt implementation accepted a numeric identifier and a null title even though its approved success response required strings. The corrected handler checks its inputs and the fixture executes both negative controls, the permitted result and a reserved-item refusal.
2. The first archive example could locate a model using a commit already known to the script. It lacked a forward reference from the archived feature. The change now carries an immutable model locator. Starting in the archive, the reviewer recovered the exact approved model and its decision, verdict and acceptance after creating a later commit with a different model at the same path.
3. The exception example initially lacked a hard budget matching its scope. The project fixture now records the approved maximum of eight decision paths per importer function. The two changes both measure nine, and only the named change can use E1. The examples also identify the exact capability added on upgrade, the functional selector for the response and the measurement behind W1.

## Scenario coverage

| Approved capability | Cases traced by the independent reviewer | Worked record |
| --- | --- | --- |
| Project policy resolution · 5 | First accepted base, ambiguous React workspace, targeted context adoption, upgrade/diff preserving bindings and removal of a required rule, scope or checker. The exception case names the original hard budget and demonstrates expiry. | [Project policy and versioned inputs](https://github.com/alta7700/architecture-harness/blob/932316c412bb74a46ef22cf36e3925cca43e8e1d/docs/architecture/policy.md) |
| Architecture verification · 9 | Successful reporter with a blocking finding, incomplete scope, context-only cycle, warning and hard limit on the same measurement, ownership transfer, helper destinations and unmodeled drivers, stale/fresh contract rename, consumer blind spot and an approved transition alongside an unrelated break. | [Verification cases and report](https://github.com/alta7700/architecture-harness/blob/932316c412bb74a46ef22cf36e3925cca43e8e1d/docs/architecture/verification.md) |
| Change assurance · 8 | Missing approval despite native readiness, late approval and rewritten history, scope expansion, timely and late second checkpoints, transitive definition and uncertain meaning, unrelated and editorial edits, duplicated domain logic and a stale model at archive. | [Worked history and revision locators](https://github.com/alta7700/architecture-harness/blob/932316c412bb74a46ef22cf36e3925cca43e8e1d/docs/architecture/lifecycle.md) |

## What ran

- **Receipt fixture.** Git 2.50.1, OpenSpec 2.2.0 and Node 24.18.0 reproduced the ancestry, canonical requirements, archive locator and four corrected-handler cases. The submitted fixture prints B and I2 as `464e195` and `28047a6`. The author also replaced the model in the disposable working tree after archival. The locator still retrieved the accepted model at S.
- **OpenSpec behavior.** The independent reviewer found native Apply ready at the design revision before a maintainer decision. At A, native Archive succeeded while the model still listed only the receipt identifier. These results explain the separate Harness gates.
- **Graph and budget evidence.** The earlier [A05](https://github.com/alta7700/architecture-harness/blob/72415892cd3b80ff267642be9e77fa9038b93eb5/docs/research/phase-1/findings/A05.md) and [A06](https://github.com/alta7700/architecture-harness/blob/72415892cd3b80ff267642be9e77fa9038b93eb5/docs/research/phase-1/findings/A06.md) probes ran with dependency-cruiser 18.9.0. The native graph exits were 0/1/1/2 for clean, direction, internal import and cycle. At fan-in 3 the JSON reporter returned 0 with an error finding and the error reporter returned 1.
- **Contract evidence.** The [A11 probe](https://github.com/alta7700/architecture-harness/blob/72415892cd3b80ff267642be9e77fa9038b93eb5/docs/research/phase-1/findings/A11.md) reproduced the rename using openapi-typescript 7.10.1 and TypeScript 5.9.3. Stale schema and types each failed freshness. The old caller compiled against stale types, then failed on the fresh type with TS2339. Draft 2020-12 validation of the worked response independently showed how a nullable referenced title or an omitted required title admits a new response.
- **Repository checks.** The named change and the whole workspace passed OpenSpec strict validation. The author verified the published report's input digest, required coverage and findings, the link from exception E1 to its approved hard binding, and the fixture on a clean export of the implementation commit. The reviewed implementation diff passed Git's whitespace check.

Reproduce the fixture and specification checks from the submitted revision with Git, Python 3, OpenSpec 2.2.0 and Node 24 on PATH. The research reports above include their separate pinned installation and reproduction commands.

```sh
python3 docs/architecture/examples/receipt-history.py --check-handler
openspec validate design-harness-architecture --strict
openspec validate --all --strict
```

The phase delivers design contracts, synthetic expected Harness verdicts and the observed checks above. Phase 4 will implement the direct graph and budget loop for local and CI use. Phase 5 will implement the complete greenfield profile, write ownership analysis and lifecycle gates. Hosted CI enforcement, a production database guarantee and the maintainer benchmark were outside this submission.
