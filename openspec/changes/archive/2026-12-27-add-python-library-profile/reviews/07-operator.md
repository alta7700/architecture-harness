# Stage 7.1 independent operator report

**Result.** I reproduced the scoped synthetic lending checks on controller `d7e8cecaf104eb4c688629fd4885a00fe4119152` in one uninterrupted invocation. The SHA-256 of the retained SHA256SUMS is `6b572f8a7f0e9ba942d57d4ba29fc51ee41055ecbfd28a08f86e58eed56a7ec9`. The run exited 0. The original and separately retained packet each passed the offline packet check. All 39 manifest entries in the copy matched.

## Inputs and execution

I started with a full `git clone --no-local --no-checkout`, detached the exact controller, checked the diff from `698fe2cff69240ab47bf71a944c80ac5795a7a23` and validated the active change strictly. I used the procedure at `profiles/python/integrated/README.md` and checked the external D1.4 decision against the selectors before running this command from the clean clone.

```bash
profiles/python/integrated/clean d7e8cecaf104eb4c688629fd4885a00fe4119152
```

I checked free space before and during the run. The controller checkout remained clean, including ignored files. The run used existing offline package caches and fresh installations. The Git receive hook ran first on a new bare repository. The local side used a separate checkout, installation, policy store and reports. Both ran on the same non-root macOS arm64 account, clock and machine. The run used Apple Git 2.54.0, Node 24.18.0, npm 11.16.0, OpenSpec 2.2.0, Python 3.14.3, PostgreSQL 18.3, uv 0.10.2 and Dbmate 2.32.0.

| Selected object | Git revision |
| --- | --- |
| Base | `a86c8b0d30cea5c32fb3f8844fcd31b238781f27` |
| Candidate received at refs/ci/candidate and checked locally | `26039a0a8bfcbfa451f6df2767bab52e260769d8` |
| Installed producer | `b6f9ae55dbdcb8ae088b2a6b1b307b64ed46f751` |
| External settings | `00f5a889c7cbfe9ab51c6e6f466f3e9c7f601a2f` |
| Pin | `5aa04e14e1b82341efc7664125b934f7881d8621` |

## Findings from both sets of raw reports

- I checked the selected SHA, separate status outputs and absent SHA. Both sides gave architecture, application and join exits 0/0/0 and returned 2 for the unreported base. I checked the join parts against the original report digests, execution IDs, bindings and verdicts. The installed pins matched the reports. Missing coverage, a missing task, wrong policy, wrong revision and an unknown profile each gave 2.
- Discovery alone exited 2 with its limited scope. Both sides covered 28 source and 28 budget entries and two contracts, with 16 precision cases per variant. Each full architecture run covered 19 SQL sites, 17 access pairs, 38 command trials, 632 command links and 13 read trials. Each full application run included migrations and effects and passed all seven tasks including typing 48 files, three domain tests, a runtime test and 49 suite tests.
- I matched holder and waiter process IDs to server records for the 14 recorded waits per side. For late commit and abort on both issue and return, the pending read still lacked the new attempt. The holder committed or rolled back respectively and the waiting retry committed. I compared recovered receipts to the stored reader, loan and copy and checked return state and event counts. The lost HTTP replies matched the retried receipts. Each final snapshot for the four recovery paths per operation had one loan and one issue event, plus one return event for the return trials.
- The separate ownership probes gave 0 for the Lending permissions update, 1 for the foreign Catalog update, 2 for the unknown migration table and 2 with both findings for the mixed case. These probes use fixture children.
- I checked both input hashes against the PostgreSQL report bytes and the raw payload digests. Stable sections agreed across 18 distinct execution identities and 12 clusters. The installed comparison passed 39 observations and 26 adverse controls.

The archive passed integrity checks for both specifications. The installed grant covers only the selected base and implementation. This run qualifies the documented local receive workflow for a synthetic service on a shared host with provisioned tools and caches. Hosted CI isolation, a separate machine or user, Docker, Node compatibility and production deployment require separate evidence. I retained the original compressed packet privately because it contains disposable scratch paths. The operating account was the available non-root account. I did not independently establish account disposability or the absence of unrelated credentials.
