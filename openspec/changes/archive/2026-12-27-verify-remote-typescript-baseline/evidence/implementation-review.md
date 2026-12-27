# Independent review of the remote TypeScript baseline

**Conforms within the qualified synthetic baseline.** I found no remaining material issue in the reviewed corrections. The consumer's authorized binding, real baseline and join remain separate. This verdict grants no adoption, release, publication or delivery approval.

| Reviewed input | Git revision |
| --- | --- |
| Agreed design D1–D5 | `24d4552821b5017e54c540580d5b49d2152fe71f` |
| Pre-implementation base | `79ee0e8dbce625c89d3ec0ae0c7912e3329140d9` |
| Executable producer | `8b95d4e068ac73272737ed573022c292e1dc857b` |
| Kit | `89f7ba68827f23e7316791347d8fd962befd40e4` |
| Synthetic base and head | `5a7809a056793c64da8f0272815d00df14326ef6` |
| Synthetic tree | `4fda80f8303f507d0cab74f61082972c982a5487` |

## Code and installation

I reviewed the cumulative 19-file diff, including the two rounds of corrections, against the approved design. Git 2.54.0 `git diff --check 79ee0e8 89f7ba6` passed. Only the pair manifest changed between the final producer and kit. I ran a fresh offline installation with Node 24.18.0 and npm 11.16.0 and tested the installed pair.

```sh
npm_config_offline=true node profiles/greenfield/start/setup.mjs install-remote-baseline "$CHECKER"
export HARNESS_CHECKER="$CHECKER"
BASELINE_TOOLS="$CHECKER/node_modules/architecture-harness-greenfield-tools" \
BASELINE_DRIVER="$CHECKER/node_modules/architecture-harness/dist/driver/greenfield.js" \
node --test profiles/greenfield/test/remote-baseline/*.test.mjs
node profiles/greenfield/test/remote-baseline/audit.mjs "$OUT"
```

I recomputed the archive hashes and installed fingerprints from 23 driver JavaScript files, 39 tool modules, both manifests and both shrinkwraps. Every installed tool module matched the producer's Git bytes. The protected runner, project toolchain and driver shrinkwrap matched this installation. The operator's independent project install had identical runner, toolchain and shrinkwrap files.

| Artifact | SHA-256 |
| --- | --- |
| Driver archive | `dbd923d454277566047bca9ca039a67795d0c69f2db35d0a8d8878602f96ffd0` |
| Tools archive | `16dac1bedfeddea492064527fa57c3463f107847dd5ce8b34664e39a70c583cd` |
| Installed runner | `b9d899166768f5a2e0aac715c9f024b4a3ef874bb75a8d05c084eb7828b8bd40` |
| Toolchain | `fb2ac64cb01491e2546f16f1c9cdd6fb8ecb53accea350cb4602564d6a0fb7a1` |
| Toolchain lock | `09b6ee229b35b82e26956dddf67994dca689f5673f2f490e7a4f442fcbce4c17` |

## Corrected findings

The installed tests passed **50/50**. I used additional independent probes for the following checks.

- **D1 and D2.** Initial and reused image IDs must match. The full database container ID anchors subsequent SQL commands. Simulated container loss and daemon changes failed without fallback. Unconfirmed cleanup retained the run label. Four invalid detached IDs were rejected. Single-owner counts rejected ten malformed strings. The shared observer rejected nine incomplete results and preserved three ordered projections, their table or census group, run and stage in one statement snapshot.
- **D3.** All 19 additional client-transfer probes were detected, including both previously missed forms involving a selected shorthand property and a reassigned sibling. The installed positive tests retained ordinary filters, imported URL values and the actual request schema. This is coverage of the documented finite forms.
- **D4 and D5.** The middleware return alias, unresolved path-item reference and invalid item types stayed incomplete. The real mounted Hono example exercised CORS on and off, a refusal and a success, generated types and actual caller compilation. A changed bound remained visible next to a different operation's evidence gap.

## Independent receipt checks

I inspected the operator's 7/7 doctor checks including the remote read witness, and the 64/64 control log. I regenerated the schema plan with the independent checker. The two PostgreSQL 18.3 preparation receipts were byte-identical. Their plan, database observations, ledger, effective policy and fixture schema agreed with the two jobs. The fixture reported no added privileges.

I matched all 13 uncached passing tasks against Git and the task log. All five method, path and operation identities matched. The generated document and client digests matched Git, and the compiler exited 0. Both Storage commands supplied exactly one success, forced rollback and late-use trace each. Success committed a change from 0 to 1. Rollback and late use ended at 0. Both late attempts were refused without dispatch. All four writes across success and forced rollback matched the expected owner, SQL, source site and callback transaction.

I replayed the audit and the normal join with my installation. The joined bytes matched exactly. The five altered inputs covering revision, application task, application database, architecture schema and package pin were rejected. The baseline, application and join each exited 0. The web complexity warning under BUD-01 remains visible.

| Original receipt | SHA-256 |
| --- | --- |
| Both preparation reports | `68f0ec91796993074541ec86fe8ab52a2e05e5703d4012bba76c542d4210a7e6` |
| Architecture | `068a2d0a0dd3056fcdba116193f78f6d9ea693e7342511a8ad6b540339e1989c` |
| Application | `5b471283ddff091c710788e329c0a49731aa8778eb7dbcf31c019264bbf3b497` |
| Join | `67997126b8e23c3d7d094c78fad9862ab3ccd3b4a697346af93508ea6a3f2967` |

I independently installed and inspected the artifacts and replayed the local comparisons. The operator executed the live engine and database jobs. This synthetic baseline exercises the single-owner commands. I exclude earlier pins and the separate shared-command run from this verdict.
