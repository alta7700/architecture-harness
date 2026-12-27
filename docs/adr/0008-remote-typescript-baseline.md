# ADR 0008 · Verify TypeScript baselines on a remote Docker engine

**Accepted on 2026-12-27.** The maintainer accepted revision `56292053f29b0b2d07a6377fe7b64780b59e35e7` after [independent review](../../openspec/changes/archive/2026-12-27-verify-remote-typescript-baseline/evidence/implementation-review.md). The [decision](../../openspec/changes/archive/2026-12-27-verify-remote-typescript-baseline/acceptance.md) records the exact 0.4.3 kit and producer.

## Problem

The 0.4.2 workers assumed the daemon could read checkout paths on the client. A remote engine could fail before contract generation or a single transaction probe. A stalled dependency installation could also outlast its parent and obscure the npm error. In the application, a field named `query` could represent HTTP data, and ordinary middleware and bounded arrays could leave the baseline incomplete.

## Decision and trade-offs

Use the selected daemon for the entire check. Transfer source and trusted inputs separately and verify their bytes in disposable volumes. This costs SSH round trips and temporary storage. It avoids shared host paths or a second deployment channel. Reuse an exact dependency build result only within that check. Keep the two workers' evidence independent.

Recognize a finite set of HTTP values, middleware and array guarantees. A field-name exemption would also hide genuine clients. Two rounds of review found missed capabilities in arrays and aliases, including reassignment beside a legitimate filter. Require stable origins and retain evidence gaps on ambiguity. Expand coverage when a real unsupported form has both a positive fixture and adverse controls.

## Scope

The [qualification record](../../openspec/changes/archive/2026-12-27-verify-remote-typescript-baseline/evidence/qualification.md) covers a synthetic project and an independent consumer on one SSH engine. The [operator guide](../../profiles/greenfield/transitions/remote-baseline.md) preserves project-side approval and rollback. A successful baseline provides no authority to deploy. PostgreSQL delivery verification still requires independent qualification.
