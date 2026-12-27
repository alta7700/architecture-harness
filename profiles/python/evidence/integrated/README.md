# Integrated qualification · Python runs

## Independent reproduction

The [independent operator](../../../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/07-operator.md) checked out `d7e8cecaf104eb4c688629fd4885a00fe4119152` whose tree contains no primary packet. The separate [packet](independent/result.json) has [manifest](independent/SHA256SUMS) SHA-256 `6b572f8a7f0e9ba942d57d4ba29fc51ee41055ecbfd28a08f86e58eed56a7ec9`. Both receive and local jobs passed with the outcomes below. Each pair ran on one provisioned macOS arm64 account. The checkout, installed dependencies, project inputs and clusters were fresh. Account disposability, separate machines and hosted CI isolation were not verified.

The coordinator compared the independently retained copy with the run output and reviewed the uncompressed contents before preserving the original bytes locally. The temporary paths in both packets refer to synthetic PostgreSQL cluster configuration files. Each of the 78 manifest entries matched. The coordinator also checked the joined job identities and matched receipts to loan, reader, key and outbox rows across 12 cases per report, including both lock orders and retries after uncertain outcomes. All four stable reports agreed across 36 distinct executions and 24 clusters.

```bash
d=profiles/python/evidence/integrated
node profiles/python/integrated/check-packets.mjs "$d/primary" "$d/independent"
```

## Primary run

The implementing operator ran the [clean procedure](../../integrated/README.md) at Harness `20461711d71b641778469d93b769f6df3bf48618` from stage base `698fe2cff69240ab47bf71a944c80ac5795a7a23`. The [review checkout](../../integrated/clean) at `d7e8cecaf104eb4c688629fd4885a00fe4119152` adds instructions, an offline audit and a separate remote regression. Its six live controller files are identical to those executed. No task completion or independent operator finding follows from this primary run.

## Reproduction and custody

Use [the operator procedure](../../integrated/README.md#prepare-the-runner) with SHA set to the review checkout for a new run. The uninterrupted primary invocation used `profiles/python/integrated/clean 20461711d71b641778469d93b769f6df3bf48618` in a clean detached clone. [Versions](primary/versions.txt) · [39 file checksums](primary/SHA256SUMS) · [Summary](primary/result.json). Check the live inputs and preserved packet from the repository root.

```bash
set -euo pipefail
p=profiles/python/integrated
git diff --exit-code 20461711d71b641778469d93b769f6df3bf48618 d7e8cecaf104eb4c688629fd4885a00fe4119152 -- \
  "$p"/{clean,controller,pair,ownership.mjs,verify.mjs,compare.mjs}
packet=profiles/python/evidence/integrated/primary
(cd "$packet" && shasum -a 256 -c SHA256SUMS && shasum -a 256 SHA256SUMS)
node "$p/check-packets.mjs" "$packet"
```

SHA-256 of the primary checksum list is `ff6e3f402f47378a25d1d7078318c47d3e57cc2bcb0be49b8b5b2b7ff5d9dad5`. The offline audit passed. Passing this same directory twice was rejected for reused execution identities. Retain the separate independent packet and check both in one invocation.

## Same implementation, independent executions

[External inputs](../../integrated/README.md#external-selectors) bound implementation `26039a0a8bfcbfa451f6df2767bab52e260769d8` to the adopted base and the exact D1.4 successor. Both installed pins and the effective policy digest in the summary matched. The [archive integrity check](primary/archive.txt) independently verified both specifications, eight requirements, 23 scenarios and the unchanged executable inputs. It did not qualify archive SHA `45473179a4af87ce88e6b56723e67e76cde87080` for installed jobs.

| Environment | Architecture | Application | Join | Separate SHA status |
| --- | --- | --- | --- | --- |
| [Git receive](primary/receive.txt), first | [0](primary/receive-architecture.json.gz) | [0, 49 passed](primary/receive-application.json.gz) | [0](primary/receive-join.json.gz) | [0, missing SHA 2](primary/receive-status.txt) |
| [Fresh local](primary/local.json), second | [0](primary/local-architecture.json.gz) | [0, 49 passed](primary/local-application.json.gz) | [0](primary/local-join.json.gz) | [0, missing SHA 2](primary/local-status.txt) |

[Receive audit](primary/receive.json) and [local audit](primary/local.json) agree on the complete scopes, seven application tasks, 28 source files, both public variants, 19 SQL sites, 17 access pairs, 632 command links and 33 read links. Both installed joins rejected a missing task, missing coverage and conflicting policy or revision with 2. Unknown profile selection exited 2. The architecture report retains the limited discovery status 2 separately.

| Isolated effects trial | Git receive | Local |
| --- | --- | --- |
| Lending writes its own row | [0](primary/receive-own.json.gz) | [0](primary/local-own.json.gz) |
| Dormant foreign Catalog update | [1](primary/receive-foreign.json.gz) | [1](primary/local-foreign.json.gz) |
| Unknown owner of the migration ledger | [2](primary/receive-unknown.json.gz) | [2](primary/local-unknown.json.gz) |
| Both issues, foreign finding retained | [2](primary/receive-mixed.json.gz) | [2](primary/local-mixed.json.gz) |

The [installed comparison](primary/comparison.json) matched all 38 command trials and the read projection after separate rechecks. It also exercised 26 changed controls. The audits identify 18 distinct executions and 12 distinct PostgreSQL cluster identifiers including the effects controls. The two full application jobs used fresh installations and full selection. Both passed strict typing and formatting for 48 files, lint, three isolated domain tests, the runtime test and 49 suite cases.

I checked the client outcomes in both original architecture reports. The last-copy winner switched with lock order. Permission trials yielded 201 or 403. Identical return keys gave two 200s and distinct keys gave 200 and 409 with reversed winners. The late and aborted issuance trials showed waits on the key, 503 and successful retry. Lost acknowledgement gave 503. Lost HTTP delivery had no client status even though the server recorded success. Both list sizes used three statements, one transaction, one lookup and no external call inside the transaction. These observations cover the scoped synthetic fixtures and the common host clock.

## Exclusions

An initial install at `e0f63b5e25344ff95d9a9673d735045c0f6abeb1` stopped on a historical npm archive SHA-256 mismatch under umask 077. No job result existed. Repeating from scratch under umask 022 inside the private run root reproduced the accepted archive pins. No expected hash changed. Earlier interrupted and disk-full trials, partial Node runs and prior stored results contribute no passing evidence here. Both environments shared one macOS arm64 account and provisioned dependency caches. No hosted CI, release or independent acceptance is claimed.

## Separate remote discovery control

On the review checkout, `profiles/python/integrated/remote-discovery` verified the operator's SSH endpoint and reported Docker Engine 29.10.2 x86_64 with PostgreSQL 18.7. Docker CLI 29.9.2 used only the explicit remote context. The probe used a temporary in-memory container data directory, SSH loopback forwarding and synthetic inputs. Cleanup checked its unique label and found no remaining containers or volumes. No local Docker daemon or local container was used by this operator.

The [compressed report](remote-discovery.json.gz) has SHA-256 `9888901354bbd9873535ee56a24112e3a866c6b19736551db1685fe344b480bd`. The fresh installation pin compared byte for byte with [the receive pin](primary/receive-pin.json.gz) after decompression. With authorization intentionally absent for the historical discovery-only control, the report had 24 links and 16 precision cases per variant. Exit 2 named only limited discovery scope. There were no blockers or warnings. The control wrapper exited 0. This observation is separate from the native policy and clock proof.
