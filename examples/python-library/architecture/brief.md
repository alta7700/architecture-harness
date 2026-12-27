# The last copy · proposed brief v1

An eligible reader can borrow the last copy of a book and a competing reader gets a conflict.

**Decision requested.** Stage 1 only, L1–L5 v1. Independent review and the project owner's decision on this revision must precede code.

## L1 · Who can borrow

`POST /loans` takes a copy ID and idempotency key. FastAPI authenticates a synthetic reader first (401 if absent). A submitted reader field cannot select the actor. Refuse new attempts for ineligibility (403), a missing copy (404) or an unavailable copy (409). Refusals reveal no receipt, roll back any claim and leave state unchanged.

## L2 · One decision and one commit

Lending owns permissions, copies, loans, attempts and events. Its pure domain decides eligibility and availability. Its application coordinates ports and decides completion. Shared infrastructure manages one pooled READ COMMITTED transaction. After claiming the key, share-lock permission, lock the copy for update, then read active loans in a fresh statement. Hold locks through completion. Revocation first means 403. Issuance first lets an eligible reader finish before revocation.

Serialize changes per copy. A partial unique index enforces one active loan. Commit one loan, one successful attempt with an immutable receipt and one keyed outbox event together for the same reader and copy. Return 201 with that receipt only after confirmed commit. Event delivery is outside scope. A queued reservation would defer the promised decision.

## L3 · Retry the same request

Claim a unique key per authenticated reader and operation. Another reader cannot recover this receipt. On conflict, lock and read the attempt separately. A missing row remains unresolved. Verify scope and request fingerprint including copy ID. Changing the copy after success yields 409 without receipt or target lookup. Replay the original 201 receipt for identical retries before checking eligibility, even after restart and loss of rights. Refusal or confirmed rollback frees the key.

## L4 · Four recovery trials

| Fault | First observation | Same-key retry |
| --- | --- | --- |
| Commit succeeds, database acknowledgement lost | 503 `unconfirmed` | Replay original 201 |
| Commit confirmed, HTTP reply lost | No client status | Replay original 201 |
| Late commit | 503 `unconfirmed`, fresh read empty | Wait, then replay original 201 |
| Eventual rollback | 503 `unconfirmed`, fresh read empty | Wait, reclaim, recheck rights and availability, issue once (201) if allowed |

An empty read cannot prove rollback. While unresolved, wait on the original key or return 503 `unconfirmed` on timeout with HTTP live. Never start a second effect.

## L5 · Proof before acceptance

Trace the same rule through pure tests, fake ports and real HTTP. Prove waits in both orders for competing eligible readers with distinct keys (201/409), identical requests (same 201 twice) and revocation. Hold commit in each pending trial and prove the retry blocks on that attempt. Inject faults after each write and before completion. Check PostgreSQL independently after each trial for one matching set per successful attempt and no aborted or duplicate effects.

**Later.** Stage 5 adds `GET /loans` for the authenticated reader's active loans and total in one snapshot. Query Catalog, the title owner, in bulk after closing it. A shared transaction would hold resources for display. Lookup failure affects only labels. Retry on refresh. Stage 6 requires separate review and owner approval for return after adoption.
