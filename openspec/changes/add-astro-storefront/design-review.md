# Independent design review

**Verdict.** Ready for the maintainer's decision on design `f411a619f961116dbdbf09fd683d47ed95e73251` against base `182008fa8af8a3d7a3d351505c8330d8704f7b30`. Independent reviewer `astro_design_review` inspected the Git diff, affected checker code and the revised obligations SITE-01, SDK-01, WEB-01 and CI-01, all at v1.

The reviewer requested changes at `9f7b211`. The second review closed six findings.

| Finding | Resolution in the reviewed design |
| --- | --- |
| The public read fixture did not establish the existing write and transaction guarantees. | Both frontend layouts use the real library backend and retain PostgreSQL migrations, Storage operations, ownership checks and rollback probes. |
| An old tab could silently read a newer catalog. | Public HTML selects an immutable edition. Requests and cache keys carry edition and category. Two tabs, two editions, category isolation and retirement have executable acceptance cases. |
| Live HTTP observations were mixed into an offline contract worker. | The installed worker owns generation, comparison and static caller evidence. A disposable application job owns live HTTP and browser observations. Both reports bind to the same revisions and policy, and page evidence identifies the served artifact. |
| A dynamic route filename or binary asset could disappear during materialization. | Required inputs are specific to each checker. The bracketed route and byte-exact hero image go through both materializers. Astro imports have source witnesses. |
| One successful product could hide missing static pages or an unsupported rendering mode. | The complete seeded inventory is compared with built files, links and sitemap entries. Per-route and project-wide on-demand rendering yield incomplete coverage. |
| The existing feature contract represents request parameters in the path. | The three reference operations bind edition, slug and category in paths with explicit response guarantees. |

The reviewer verified the real `Storage.acceptCopy` and `Storage.moveCopy` exports, exercised the existing contract comparer with edition and category path parameters, and observed it reject a missing 410 guarantee. OpenSpec 2.2.0 strict validation passed for all eight items, and `git diff --check` passed. Runtime storefront qualification, measured first-screen observations and hosted execution are implementation acceptance tasks.
