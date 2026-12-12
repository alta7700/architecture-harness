# Reproduce the 0.3.2 literal result comparison

Run from the root of this proposal's checkout with Node 24, a fresh destination for the checker and a dedicated PostgreSQL 18 test database. Set `HARNESS_POSTGRES_URL` to that database. The example creates a uniquely named schema in the test database and removes it when finished. The observer uses a separate read-only session.

```sh
export HARNESS_CHECKER="$(mktemp -d)/checker"
node profiles/greenfield/start/setup.mjs install-uow "$HARNESS_CHECKER"
d=openspec/changes/archive/2026-12-13-bind-uow-receipts-to-persisted-orders/evidence
node "$d/reproduce.mjs" > "$HARNESS_CHECKER/observed.json"
diff -u "$d/observed-032.json" "$HARNESS_CHECKER/observed.json"
```

The two trials read actual committed rows and use the installed pair-result comparator. They supply no application traces, so its independent trace checks report gaps. The stored output records only which value comparison failed, the order numbers and row counts. Full public-command and CI verification are acceptance tests for the proposed change.
