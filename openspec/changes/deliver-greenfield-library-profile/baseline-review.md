# Library application checkpoint

The maintainer approved the outer design at `137860d`. This checkpoint presents the running intake and shelf application for a separate decision. Task 1.3 covers this behavior. Runner onboarding and adoption (2.4), the versioned transfer design (3.1) and feature acceptance each have their own later decision.

| Input | Revision |
| --- | --- |
| Harness source and baseline CI | [d44b061](https://github.com/alta7700/architecture-harness/commit/d44b06176ec0909c4d834b3f582538d99f3654c0) |
| Library source in its own Git history | `aa1c28ad7188437ca1888c27944a828d67139c45` on `baseline` |
| Library tree in both repositories | `90071b68ce2611204939d4bb3ecdf0d15f7f2576` |

## Reproduce the checkpoint

From the Harness checkout run the following commands. The first checks the bundle bytes. The next two restore the independent library and identify its revision and tree. The library [README](../../../examples/library/README.md) contains the database, build, start and test commands.

```sh
(cd examples/library-history && shasum -a 256 -c library.bundle.sha256)
git clone --branch baseline examples/library-history/library.bundle /tmp/library-baseline
git -C /tmp/library-baseline rev-parse HEAD 'HEAD^{tree}'
```

Open the library, accept two copies of the same title on the same shelf, and reload the page. Both inventory numbers remain visible. Selecting a different shelf reads its own contents. The fixed reference collection contains synthetic books and shelves. Copies are created through the public operation.

## Verification

- A clean clone from the retained bundle built with Node 24.18.0. The backend registry reproduced the committed OpenAPI document and generated types. Both TypeScript projects compiled, including the React caller.
- The integration suite passed against PostgreSQL 18.3 and Chromium. It accepted two copies of one title through the browser and found both numbers after reload. It also checked the narrow viewport and an independent shelf. Against a shelf of capacity two, three HTTP requests produced two 201 responses and one 409 with `SHELF_FULL`. Reapplying setup and reading through a new database pool preserved the two records.
- The application registry exposes the two baseline operations. The proposed move URL returned 404. The source registers intake and shelf viewing only.
- The adopted Harness checker at `ae3e46f` checked `7073264 → d44b061` for `pr-6` and exited 0 with the three previously reviewed complexity warnings in Harness core, driver and profile.
- Hosted CI passed the library job with PostgreSQL and Chromium and the Harness accepted-base project check on the application revision. [Library CI](https://github.com/alta7700/architecture-harness/actions/runs/46750419782/job/143011671310) · [Project conformance](https://github.com/alta7700/architecture-harness/actions/runs/46750420172/job/143011672239)

## Independent implementation review

**Ready for maintainer approval at d44b061.** The independent reviewer examined the final library tree against the approved design, installed from a clean Git archive, rebuilt the application and passed all four tests. Eleven independent JSON Schema examples checked the path, intake body and public response shapes, including ordinary, Unicode and invalid identifiers.

| Finding | Verified resolution |
| --- | --- |
| The database rejected a zero byte in a book or shelf identifier, producing HTTP 500 for an invalid request. | The shared input schema returns 400 with `INVALID_REQUEST` before the database call. The HTTP regression checks both JSON fields and the encoded shelf path. |
| The OpenAPI generator included a JavaScript regex flag in the published pattern, invalidating ordinary identifiers. | The published pattern accepts library and Unicode identifiers and rejects zero bytes. A regression test interprets the committed pattern independently of the generator. |

The reviewer restarted the real server and found two copies of one title on their respective shelves in React. A full shelf refused intake and retained its contents. In a separate last-slot check the reviewer observed PostgreSQL blocking the second session on the first writer's shelf lock. After the first transaction committed, the second request received 409 and a fresh read showed one copy. These observations cover intake at this checkpoint.

**Application acceptance reopened.** This report preserves the behavioral evidence for library revision `aa1c28ad7188437ca1888c27944a828d67139c45`. The maintainer requested a DDD reference implementation with an application-owned Unit of Work. Task 1.3 now requires a new application revision, implementation review and maintainer acceptance. The [amended design review](design-review.md#unit-of-work-amendment) records the current decision point.
