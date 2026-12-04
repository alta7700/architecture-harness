# Deployment adapter and recovery

The project owns the adapter, environment mapping and credentials. Configure its exact trusted revision independently of candidate code. The controller invokes the executable with one action argument and JSON on stdin. Stdout carries a single JSON response. A timeout, invalid response or nonzero exit holds the operation. The controller bounds each invocation to 120 seconds. Longer physical operations must use a target-side worker with durable status and fencing across retries.

| Action | Contract |
| --- | --- |
| publish | Read the local archive, verify its supplied sha256 digest, store immutable bytes and return that digest. Retain all artifacts that can still be recovered. |
| migrate | Use the environment-specific database and versioned migrator from the selected release. Acquire the target's fence; validate its operation ID and generation before applying. Record completion durably. Retry the exact migration idempotently. |
| deploy | Activate the previously published digest and exact source with this target, generation and operation ID. Reject a stale generation at the point where work becomes effective. |
| observe | Query actual ready instances and their release identity. Return source, digest, ready, fence and settled. During a mixed rollout the target has no single healthy identity. For a known empty settled target return null source and digest. |
| smoke | Call a non-destructive public operation and verify its expected response and release identity. Return ok, source and digest for the served release. |
| fence | Cancel and settle the previous writer or establish a target-side generation that stops its delayed writes. Return the new fence and settled only after this is true. |
| compatible | Check the previous artifact against the currently migrated schema and return ok for an authorized recovery. |

### Compose host

Keep separate projects, networks, database URLs, volumes and secrets per environment. One host-side worker serializes activation by environment, persists generation and observed version and owns the only deployment credentials. Resolve the published manifest to an image such as `registry.example/app@sha256:…`. Supply the immutable reference through the project-owned Compose file. Run the migrator from that image with `docker compose -p app-dev run --rm migrate`, then activate with `docker compose -p app-dev up -d --wait --wait-timeout 90`. Inspect the running container image ID and readiness, query `/version` and the project's public read operation, then store the observed release. Inspect `docker compose -p app-dev logs` on failure. Killing a CI client does not cancel a host-side job. The worker must fence the job at the deployment target.

### Kubernetes

Give each environment a namespace, service account, database and secrets. Run migrations in an idempotent Job identified by release and generation. Wait for Job completion, apply the image digest and release identity to the Deployment, then use `kubectl -n app-test rollout status deployment/app --timeout=90s`. Compare ready Pod imageIDs with the manifest, check the Service/ingress release identity and perform the project smoke operation. During an incomplete rollout return unsettled. Inspect Job logs, Pod events and application logs. A single authorized controller should enforce a persisted generation and resourceVersion before each write; stop or fence all outstanding workers before confirming a newer generation. Merely deleting a Lease cannot stop an old process that can still update the Deployment.

### Failure and recovery

An update to prod records the desired source and reserves the operation atomically. It becomes healthy only after live readiness, identity and smoke pass. Inspect the ledger and provider together. Copy the exact pending operation ID into the manual recovery dispatch so a later repeat cannot act on a different rollout. A lost acknowledgement after a real rollout is resolved by the owner through `reconcile`; this fences older work and observes the exact deployed release. `resume` also fences and observes, then replays the *same* pending migration and rollout if the target demonstrably still serves the prior healthy version or is known empty. An unknown third version keeps the hold. `recover` requires explicit owner authority, a prior healthy artifact and a positive schema-compatibility check before reactivating it. A failed smoke on the chosen release blocks promotion even if the image is running. Check the observed healthy record and public response after retry or recovery.

The project appoints a database recovery owner, documents its backup retention and tests restoration separately. Use expand/contract migrations when the prior binary must remain deployable. For irreversible changes record a recovery plan, including how to restore service and account for writes made after migration, before releasing. Automated release recovery preserves the database. Test the adapter against a disposable environment for each actual hosting choice.
