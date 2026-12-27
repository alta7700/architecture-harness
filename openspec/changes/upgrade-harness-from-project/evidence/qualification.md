# Project-root upgrade qualification

The published single-file launcher at `5783d25adc890ad0e68a847a9ee026242e0299fc` loads the independently reviewed engine `bc25a724dc8495baea87b323445111cd09bca175`. Its SHA-256 is `fb20e2433fc8356afe72fad519ab4f1a63f14b00c70619aa5d21a8934dca23e8`. The catalog pins the source 0.2.1, compatible historical 0.3.0 and target 0.3.1 installations separately. [Release catalog](../../../../profiles/greenfield/upgrade/releases.mjs) · [Reviewer findings](implementation-review.md)

## Observed controls

| Check | Result |
| --- | --- |
| Root regression suite | Node 24.18.0, `npm test`, 66 passed. The two project-upgrade test files contributed 17 cases. |
| Package distribution and OpenSpec | `npm run verify:package` passed its clean, blocking and incomplete examples. OpenSpec 2.2.0 `openspec validate --all --strict` passed all 11 items. |
| First consumer | The released launcher prepared a review branch in an isolated copy. The original and prospective revisions each passed all six uncached Nx targets. OWN-01 checked 14 sources and identified four write witnesses. Two independent database observations agreed. Preparing the upgrade preserved the development branch. The prospective receipt is distinct from acceptance or integration. The actual consumer retains its original adoption. |
| Historical target against the first consumer | The unchanged 0.3.0 release rejected three original transaction observers with exit 2. The 0.3.1 transaction adapter ran all three unchanged command recipes on disposable PostgreSQL 18. |
| Unknown target | `harness upgrade --to 9.9.9` returned 2 and listed the two supported target versions. |
| Failed application target | The separate neutral task control passed its original baseline join, then `library-checks:domain` failed in the prospective application worker. The launcher returned 1 and left only `dev`, with no review ref. [Fixture builder](../../../../profiles/greenfield/test/upgrade-task-control.mjs) |
| Inconsistent transaction fixture | On an earlier neutral history the historical baseline and prospective run passed, but the adopted baseline returned 2. The original transaction fixture referenced SQL outside the verified migration inventory. The qualification fixture now binds its single versioned migration to both the migration and transaction checks. [Earlier Linux run](https://github.com/alta7700/architecture-harness/actions/runs/48441597949) |
| First hosted installation and two-actor publication | The legacy verifier blocks an unadopted verification workflow. Local tests cover status publisher, actor, PR origin, exact decision and payload restrictions. The positive protected consumer PR with two independently authenticated GitHub actors has not been exercised. [Hosted prerequisites](hosted-bootstrap.md) |

## Linux end-to-end run

GitHub Actions downloaded the published launcher into a clean project with an empty cache on Linux. All six uncached application targets ran on the neutral project. The review and owner records in this run were issued by the synthetic local-channel fixture. [Run and artifacts](https://github.com/alta7700/architecture-harness/actions/runs/48442865259)

| Git object | Revision |
| --- | --- |
| Base | `eca08a620c8f76a0e2a49b0a92d48b221c777bd2` |
| Origin | `43ffe1d632fdaa6f5ce560f11bec1a4f92a0b73b` |
| Review | `9296b5a48e60c4bb86f9b922aba53778e1dba66e` |
| Decision | `e08d40558ffdbeee19e5e5576eb66e6b432d4507` |

The prospective receipt SHA-256 is `277a2e9e58699a77c363b893b3dbfb08f6c7966014ed459a168b40ec7866bfcd`. The final schema SHA-256 is `fd17aaff290db8fab340878e5e050f83c6ee4e43bec00615721f1b69d03ade4c` and the migration plan SHA-256 is `380f7893d5368c9e86b2504d09668c4b933c19e755057171aecab6ca96462017`.

| Check | Exit | Tasks | Joined report SHA-256 |
| --- | ---: | ---: | --- |
| Original B/B | 0 | 6 | `08691afdef5ec373c77c6d7c8498b3be32e53713d3777eab31e9916fdc221aa8` |
| Decision D/D | 0 | 6 | `3ecb74600de8ca99656c9740d27be32c25c9fb3e55d55e99a0635ec73d57a663` |
| Integrated target | 0 | 6 | `60e766870d4be055744c0e9e4823c63e45a57582d1a1025deadb61b507963254` |
| Historical replay | 0 | 6 | `f62c78a36fea7bbf6f64442989124e6b9a42837613d09d32b6b586e85f18f7f8` |
| Verified no-op | 0 | 6 | `43c5417d74cff2a1fd9e0392172664921a9fe196a65f1b075ef4b0f513cc8df8` |

A separate independent reviewer reconstructed the decision from the fixture records on macOS and ran the architecture gate on its own migrated PostgreSQL instance. All ten required results were present. Both commands produced the required transaction observations. The same ordinary complexity warning appeared on B/B and D/D.

## macOS rehearsal

On a separate project-only clone with an empty launcher cache, the launcher reproduced the Linux B, O, R, D and prospective digest. The local target `dev` advanced to `e08d405` after the final baseline. The integrated D/D and original B/B then passed independently. A repeat at D reported `verified current release` with exit 0. The repeated checks had the same six tasks and artifact digest as Linux. The operator's real development checkout was outside this rehearsal.

The compatible 0.3.0 fixture also reached a reviewable settings proposal at `847d19ab184cae95e5e4e6b70fbc13ec2237a828`. Two host attempts to resume reported incomplete historical B/B evidence. One application worker produced no report, and one 0.2.1 contract worker produced no observation within its time budget. Both left the review branch intact. A subsequent resume on that branch passed the historical checks and the target D/D at `414c15509e165f57bffb02bc41ba697671faabd0`, then advanced the local target. The original 0.3.0 distribution was used throughout. [CI matrix for both supported releases](https://github.com/alta7700/architecture-harness/actions/runs/48446886798)
