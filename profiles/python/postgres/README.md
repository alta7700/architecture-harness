# PostgreSQL qualification

The installed [job guard](../discovery/migrations.mjs) takes two immutable Git snapshots, protected history, reviewed additions and the trusted job continuation. Select the base and additions outside the candidate. Each job checks both inventories independently before invoking its continuation. Discovery also checks before either factory runs. Read only committed regular blobs. The supported layout uses one flat db/migrations directory, twelve-digit versions, lower-case names and no executable files. The runner materializes a fresh tree. Uncommitted files do not participate.

Use Dbmate 2.32.0 from [tools.sha256](../../../examples/python-library/tools.sha256) on a provisioned PostgreSQL 18 database, with DATABASE_URL set by the runner. From the verified copy run the same command before first start and before starting updated code.

```sh
DBMATE_NO_DUMP_SCHEMA=true dbmate migrate --strict
```

The version journal cannot detect an edited historical file. The [controls](../controls/migrations.mjs) exercise the installed gate for both job names and the earlier discovery entry point. No acceptance or application suite selection is implied.

## Transition fixture and SQL subset

[The second migration](202612260002_titles.sql) is an additive synthetic review fixture. It adds only Catalog titles, keyed by copy ID, without a cross-owner cascade. The protected transition selects this installed file and its digest. It grants no adoption or permission to change the example. The failure control adds division by zero after DDL in a separate runner-only copy. Compare [Dbmate proof](schema.py) for an empty database, populated upgrade and rollback. The journal, catalog and all five business tables must survive repeated migration. Execution links retain the original server session, statement line and XID. PostgreSQL clears the virtual transaction on abort before logging the explicit rollback.

[Source extraction](source.py) covers direct repository calls in the first-loan layout. The operation uses the application port names and owning infrastructure directory. Inspect source spans, bind expressions and the Git blob and SHA-256 of each file. Use literal SQL or Path(__file__).with_name('query.sql').read_text() inside the owning infrastructure directory. Simple literal assignments, conditional expressions and closed concatenations expand to all alternatives. Bind external values with positional dollar parameters. An interpolated external scalar violates binding. An open identifier, escaped method, opaque loader or unknown operation leaves a gap. Complex scope, reflection, custom drivers and arbitrary Python data flow are outside the supported subset.

[Effects](effects.py) uses the installed libpg-query 18.3.0 grammar and a real prepare under the borrower role. Inspect role, effective search path, relation OID, actions and locks. The synthetic ownership map covers the five Lending tables and Catalog titles. Rules, inheritance, row security, functions, triggers and updating cascades may add hidden work. Report the first unresolved edge and keep any direct foreign write. [Fixtures](edges.py) exercise these gaps on a separate disposable catalog. No instrumentation of example tests supplies this proof.

## Inspect command and lock witnesses

[Scenarios](scenarios.py) bind synthetic actors to real HTTP requests. [The trusted parent](wire.py) starts a new process per request. Only a private borrower login crosses into the sandbox. It allows outbound traffic to the one loopback database relay, denies writes, forks, signals and access to the private cluster. The parent owns both ends of fault injection, reads PostgreSQL JSON logs and takes fresh read-only repeatable snapshots through the separate witness login. Never use private data. The in-process hook provides callback, live task, scope and source information. Independent PostgreSQL and HTTP evidence is mandatory. The instrumentation assumes ordinary candidate code. Host compromise and replacement of interpreter hooks are outside its trust model.

Inspect evidence.backend.payload.checks.commands.raw by trial. Match each call's process and streams[0].pid to its session in server. Match links by trial, PID, task and dispatch index to trace.events and server line number. Verify SQL, bind details, virtual transaction and XID including aborted effects. The parent records the command completion and idle state before forwarding confirmation. A reset uses a separate pool task. A replacement connection after transport loss must be idle. Check before, steps and after for all Lending rows. The [negative source controls](../controls/commands.mjs) retain the 201 and durable loan while changing commit timing, isolation or retained access.

For [contention](races.py) the suffix identifies the first participant. In copy trials participant 0 is Ada and 1 is Ben. For key trials both use Ada and k from distinct processes with independent gates. In permission trials 0 is issuance and 1 is revocation. Inspect wait.holder, waiter, blocking_xid, target and blockers. Match contention.line in the waiter session to the exact SQL and detail for book, the authenticated key or Ada's permission. Compare the holder's prior operation and binds. The separate monitor must see the wait before the pending snapshot and release. Use the final snapshot and actual HTTP results to check the order-dependent outcome. No duration threshold decides the winner.

## Recovery

[Four trials](recovery.py) exercise different acknowledgements. Inspect each call's streams, trace.events, http.client, http.status and http.delivered. With ack the relay reads COMMIT and ReadyForQuery from the database and withholds both. With http it relays confirmation, captures the actual service response and closes a separate client socket before sending any bytes. In both trials verify the observer's initial snapshot, change of eligibility, new process, identical 201 receipt and changed-input conflict. With late and abort the upstream transaction remains open after the initial 503. Match the empty initial snapshot, live key wait, pending snapshot, release, confirmed result and retry. Compare the exact generated ID and timestamp in the returning row, binds, HTTP and all three durable records. Sequence gaps after rollback are expected.

[Reconciliation](verify.py) requires the protected claim, prior-attempt and prerequisite statement shapes derived at installation from the trusted first-loan source. It ignores parser offsets. A changed predicate or unqualified equivalent needs further proof. Ownership analysis covers all alternatives independently of this narrower runtime scenario. The suite supplies the trial inventory and business expectations. [Adverse replays](suite.py) mutate copies of actual captures. Treat these as verifier tests. They do not describe failures observed in the sample.

## Reproduce stage 4

Use Bash from a trusted full Harness clone on macOS arm64 with the [stage 2 prerequisites](../README.md), [discovery dependencies](../discovery/README.md) and SSH access to the authorized remote Docker context. Supply the independently expected SSH URI as DOCKER_ENDPOINT. Only the discovery regression uses Docker. The PostgreSQL qualification runs on native loopback clusters. The [replay](../replay-postgres) creates a fresh clone, checks the selected revision and leaves its review directory for inspection. Cold installation needs the npm and uv registries. With populated caches, export npm_config_offline=true and UV_OFFLINE=1.

```bash
export DOCKER_CONTEXT DOCKER_ENDPOINT
profiles/python/replay-postgres
```

The [preflight](../remote-context) requires both variables, a nonempty SSH authority and an exact match with the endpoint from docker context inspect. Run `profiles/python/controls/remote-context` to exercise missing settings, an empty authority, a local socket, an endpoint mismatch and the matching control. This test substitutes a shell function for the Docker command and only accepts a synthetic metadata request. It cannot start Docker Desktop, contact an engine or change a context.

For a single probe use a new destination in the trusted checkout. Supply the same remote context environment throughout.

```bash
set -euo pipefail
export PATH="/opt/homebrew/bin:$PATH"
work=$(mktemp -d /private/tmp/ah4.XXXXXXXX)
export CHECKER="$work/checker"
node profiles/python/install.mjs "$CHECKER"
node profiles/python/install-discovery.mjs "$CHECKER"
node profiles/python/install-postgres.mjs "$CHECKER"
git clone -q -b dev "$CHECKER/python/first-loan.bundle" "$work/project"
cd "$work/project"
head=$(git rev-parse HEAD)
node "$CHECKER/postgres/job.mjs" architecture "$head" "$head" > "$work/baseline.json"
```

The [installed job](job.mjs) accepts job, trusted base SHA, candidate SHA and the baseline or transition fixture. The application job qualifies migration and SQL checks. Architecture also requires all command trials. The effects-only and single diagnostics are isolated negative controls with different plan digests. Neither a diagnostic nor a full PostgreSQL pass grants application readiness. Discovery still returns 2 until qualification and independent adoption. The first-loan reference operation, protected fixture inventory, role and supported layouts are deliberately bounded. Further operations can reuse the runner, database, observer, session reconciliation and verdict path with their own reviewed commands and outcomes.

[Recorded evidence and limitations](../evidence/postgres.md)

## Read and cost witnesses

For the standalone service use the service scope. The installed worker follows the endpoint's captured application handler, the injected functions and repository classes. For class methods it intersects the latter with calls in the captured application function, including nested callbacks. The AST checks the literal decorator and all alternatives at every SQL site, including calls that did not run. Missing composition leaves operation attribution incomplete. The infrastructure path and migrated catalog still establish known foreign effects. A new operation does not need an analyzer constant. The supported composition subset is direct functions, captured factories and direct port method calls. Dynamic bindings and opaque effects require more evidence.

In the PostgreSQL report inspect evidence.backend.payload.checks.reads. For each raw trial, match call.trace.events to server lines using links, PID, SQL, bound arguments and virtual transaction. Inspect effects.links for parameter types, result fields and owners. The page and count must run together under REPEATABLE READ READ ONLY. The proxy confirms COMMIT before pool reset and a separate Catalog statement. Extended protocol execution can finish before Sync ends the implicit transaction. Check the different virtual transactions and surrounding resets. A fresh independent observer covers all Lending rows on each side. The closed trial changes the fixture by one microsecond past midnight after a loan issued one microsecond before midnight. It exercises both a null and a populated return time.

The diagnostics count application SQL excluding BEGIN, COMMIT, ROLLBACK and pool cleanup. Transactions count explicit transactions. Single-statement autocommit reads have no explicit transaction. Compare one to twenty. The expected batch takes three statements in either case, with one explicit transaction and one lookup. The [per-row control](../controls/growth.mjs) grows from 3 to 22. Its failure concerns the promised bulk call. No duration or arbitrary cost limit applies. Empty pages skip Catalog. The responder trial injects a pipe request to a separate process between the count and COMMIT. Inspect externalInside, external.observed and streams[0].requested. Normal calls have no interaction with that responder. The network sandbox denies real outbound dependencies. This probe covers the controlled channel only.

In commands.diagnostics inspect each request separately. Issuance on the success path uses seven statements and one transaction. Eight waits have independently observed holder, waiter and row witnesses in the contention and recovery trials. A missing wait record outside the controlled trials proves no absence of transient contention.
