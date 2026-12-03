# Workspace discovery checkpoint

The independent reviewer cleared the read-only `onboard` command at Harness producer `a44286ed212af9c0615485fb9d206bf1fd8d5ebf`. It locates backend and React candidates in the committed npm workspaces for a human onboarding review. A complete feature check still requires the installed greenfield capabilities and explicit library adoption described in tasks 1 and 2.

The first candidate included a React call from a file excluded by the committed TypeScript configuration. An invalid compiler option and a syntax error could also produce an apparently complete result. Discovery now resolves the selected files with the pinned compiler's matcher on a Git-only directory inventory and reports invalid options and syntax. A second review caught declaration files with `.d.mts` and `.d.cts` extensions. The reviewer reproduced the corrected results for all three declaration formats and their executable counterparts. Tests also cover shadowed names, erased imports, renamed workspaces, ambiguity and an uncommitted extra entry.

| Verification | Observed result |
| --- | --- |
| Clean producer, Node 24.18.0, `npm ci --ignore-scripts`, `npm test` | Seven tests passed. |
| `npm run verify:package` on macOS and in the [Linux job](https://github.com/alta7700/architecture-harness/actions/runs/47078853374/job/144157151267) | Both manifests contain 44 control runs. Both tarballs have SHA-256 `85773c965daca5d49919ebaf7d374e75868cca9c4b986aef14447d1c7576a1dc`. |
| New consumer, install the tarball and run `architecture-harness onboard --revision 590e4bceeac701d08ac1227ff79cb0cbf56a5ea6 --format json` in the retained library repository | Exit 0. Hono at `apps/api/src/app/server.ts:9` and React at `apps/web/src/main.tsx:74`. Lock blob `60b1d366e091ff1ba76397e2ab112dc8f76dd070`. |
| Same installed package, ordinary `check` from the accepted library application `a617fd9b` through the candidate binding `590e4bce`, using full commit IDs | Exit 2. The accepted library base has no `.architecture/adoption.json`. |
| Harness check of the package change with the adopted Phase 4 runner | Exit 0 with three existing module complexity warnings. The [hosted project check](https://github.com/alta7700/architecture-harness/actions/runs/47078853374/job/144157151555) also passed. |

This package digest identifies the discovery checkpoint. On 2026-12-03 the maintainer adopted the [UOW-01 catalog amendment](../../../../docs/adr/0004-owner-local-unit-of-work.md) and the [Storage intake binding](https://github.com/alta7700/architecture-harness/blob/0a2a56bc4496d3879564937226857989bcbb3325/examples/library/architecture/decisions/adopt-storage-uow.json). Project adoption of the complete checker is tracked by [task 2.4](tasks.md).
