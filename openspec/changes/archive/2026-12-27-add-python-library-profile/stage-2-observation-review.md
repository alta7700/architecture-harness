# Independent stage 2 review · Python observation tasks 2.1–2.3

**Verdict** · Conforms for tasks 2.1–2.3 on `c52fc69036e1b71db3c090efdf09963a79d1efaf`. I repeated the review after corrections at `337506ade1c6278bf1167a6ae87e350345788e10` and verified the final installed pin. Node compatibility (2.4), stage acceptance, project adoption and release require separate evidence or decisions.

I used a separate full-history clone, detached at the reviewed revision, with an empty installation destination. I compared the Python observation, adapter and installer changes from `face0eec4dd3edfbe62b6cdb6b7563f2198827a5` against the authorized [design](design.md) §§4–6 and [tasks](tasks.md) 2.1–2.3 at `deba49d439b592a3b0f430fac6e9869105495e49`. I used the synthetic first-loan bundle and local disposable clusters. The shared worktree was untouched.

## Findings and corrections

On `2446d2a9e045333f797aa33f46e438201300aac2` I reproduced a passing installed reduction after assigning the source origin to an execution link. I also passed a reused pre-transaction snapshot, borrower records relabeled as the observer and a denied permission result directly to the Python reconciler. All three inconsistent records returned zero. These were separate consistency checks inside the recording boundary. This distinguishes capture consistency from digest verification on disk.

- **Resolved · link provenance.** The reducer now checks the precise origin for each kind, the link field set and the complete expected inventory. Replacing the execution origin with the source origin or an arbitrary string produces exit 2. In the known escape case the independent session finding survives.
- **Resolved · observer and session.** The authenticated role, authorization, structured user, database and disconnection must agree. Exact observer statements run on separate read-only sessions around the measured statements. The snapshot interval includes every assigned XID and requires its completion. Reusing the initial snapshot, retaining a pending XID or relabeling the borrower fails closed.
- **Resolved · driver observations.** Substituting an ineligible reader, unavailable copy or active loan contradicts the synthetic initial state and yields exit 2. Removing a read result or using a different dispatch method also yields 2.

## Independent reproduction

I used native macOS arm64, PostgreSQL 18.3, Dbmate 2.32.0, CPython 3.14.3, asyncpg 0.32.0, uv 0.10.2, Node 24.18.0, npm 11.16.0 and Ruff 0.17.8. I checked the eight native binary digests against the reference tool list. I used private offline npm and uv caches. Fresh capture needed loopback access to the isolated PostgreSQL servers.

1. Ran the [clean installation and replay commands](../../../../profiles/python/README.md) with `npm_config_offline=true UV_OFFLINE=1`. The installer resolved 33 locked Python packages and installed 15 runtime packages. Regenerating the manifest with `node profiles/python/manifest.mjs 337506ade1c6278bf1167a6ae87e350345788e10` produced a byte-identical file, SHA-256 `ed2487af486621929cf57a9e6e70a6aa582fcae896aec74489166230f45cebed`. The clean installation passed. An altered worker and a missing runtime each returned 2 with a diagnostic and no accepted child payload. In an additional disposable copy I altered the capture, manifest and lock separately and introduced an unlisted worker module. All four controls returned 2 with a null payload.
2. Ran `node profiles/python/fixtures.mjs "$CHECKER"` and compared output with [the stored digest rows](../../../../profiles/python/evidence/payload.txt). All seven rows matched exactly. Positive, violation, missing, mixed, unsupported, blind and baseline gave 0, 1, 2, 2, 2, 2 and 0. Mixed and blind each retained the session finding.
3. Ran installed `worker/probe.py` with `-B` using both `replay` and `capture` against the pinned bundle. Each suite passed 30/30 including 26 missing or inconsistent evidence controls. The command verifies the expected case verdicts. Its process exit was 0 for each complete suite.
4. Ran `ruff check profiles/python/worker`, `ruff format --line-length 100 --check profiles/python/worker` and `git diff --check face0eec4dd3edfbe62b6cdb6b7563f2198827a5 c52fc69036e1b71db3c090efdf09963a79d1efaf`. All passed.

| Fresh run | Case exit | Transaction witnesses | What I verified |
| --- | --- | --- | --- |
| baseline | 0 | 18 | Both attempts staged effects and rolled back. |
| repeat | 0 | 20 | The same backend served two attempts and repeated the same query from distinct sites. |
| escape | 1 | 26 | Three borrower sessions including two permission updates rolled back. Identical final rows still yielded a finding. |
| blind | 2 | 0 | Server records retained the extra sessions outside the hooked dispatch stream. The violation survived the unresolved sites. |

In my fresh repeat run, dispatches 2 and 3 had the same SQL and arguments. The source lines were 54 and 57. The corresponding PostgreSQL log lines were 13 and 16 in one session. The first outbox insert completed at statement line 36 and rolled back at line 38 under XID 763. The second completed at statement line 66 and rolled back at line 68 under XID 764 on the reused backend. Independent snapshots went from `763:763:` to `765:765:`. The five tables matched before and after. Fresh result file SHA-256 was `93ddea71703348e499dfb2b3cbf201e4592561468131ef68e1038f9f3a5c8f10`. Run IDs, backend lifetimes and timestamps change on replaying the experiment against a new cluster.

## Additional controls by the reviewer

I kept the runner plan fixed and mutated disposable copies of the installed positive and violation payloads. All 216 positive and 258 violation mutations yielded exit 2, retaining the original blocking count. I removed and substituted each witness, link and binding field separately. I removed each complete witness together with all three links and renumbered the survivors. I rotated each origin and moved each link to another obligation. I also exchanged source sites or server lines, changed raw inputs and tried an unsupported version. The replay runner obtains its expected inventory from the separately pinned recorded results, and the inventory digest covers all 13 fields of each witness. The reduction checks one validated link of each required kind per witness.

Separately I ran 17 direct mutations on both repeat and escape for both the recorded and fresh trials. All 68 returned 2 with an empty link set and the original violation list. These included dropping the outbox dispatch, removing all driver events, reusing the old snapshot, changing a role, changing the result or method of a read, assigning identical statements to the same site, removing XIDs, substituting a task or session and reordering calls.

## Scope of this verdict

The evidence is sufficient for the authorized serialized first-loan experiment. Source expectations derive from the pinned fixture and its controlled variants. The runner owns the two request keys and the capture inventory. The checker relies on protected observer output, session logs, trusted instrumentation and prequalified binaries. Using the inventory of a fixed recording for this replay is appropriate. Maintaining a second manual SQL inventory for a new project would require a separate design decision. Concurrent dispatches, other drivers, arbitrary source trees and other log formats require fresh qualification. The PostgreSQL test proves staged writes and rollback on the observed path. Recovery, cross-run behavior and full project selection remain in later stages.
