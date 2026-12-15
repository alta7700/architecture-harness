# Reproduce the 0.4.1 failures

Use Node 24, npm, Git, Docker and psql. The scripts use the published 0.4.1 checker and PostgreSQL 18.7 in temporary containers on loopback. From a separate Harness checkout at kit `6886218ff9b5ea18548f14c6c2cd6aba2aeb678e`, run `node profiles/greenfield/start/setup.mjs install-navigation NEW_DIRECTORY`. Set `KIT` to that checkout and `CHECKER` to the new installation. Run these commands from this evidence directory.

## Parent row lock

```sh
actual=$(mktemp)
node row-lock-041.mjs "$CHECKER" > "$actual" && diff -u row-lock-041.json "$actual"
```

With only column SELECT, an ordinary query succeeds and the locking query fails with SQLSTATE 42501. A measured one-column UPDATE grant lets two invocations lock the same desk in both orders. PostgreSQL reports the holder while its peer waits. Ordinary SELECT can still read the row. The original desk remains the same. The installed classifier records a read with no write effect and refuses the exact grant. The direct DML control on a different table passes.

The script feeds the installed privilege checker a small command inventory and trace assembled around real PostgreSQL calls. The callback attribution is supplied by this fixture. The database supplies session and transaction identity, row counts, ACL and lock waits. The old verifier receives no command-bound wait proof. The full public-API worker and independent join belong to candidate qualification.

## Comparison of two captures

```sh
actual=$(mktemp)
node shared-review-041.mjs "$KIT" "$CHECKER" > "$actual" && diff -u shared-review-041.json "$actual"
```

Two real installed checks on distinct commits with identical trees pass. The public Orders fixture has a read-only participant and an adopted claim, uses proof version 2 and has no persisted-receipt binding. Independent replay validates 31 observations per revision. The lifecycle comparator accepts the same report twice and rejects the two independent captures. Recomputing the expected v2 run ID from the protected plan for every single, paired and expiry event establishes that these references are the only differences in the 31 command rows. Six other transaction rows and the command summaries match.

The negative controls alter copies after capture. The old replay identifies a wrong public result as a confirmed violation, and missing or foreign execution identities as incomplete. Its v2 worker returns exit 2 in all three cases. The JSON keeps confirmed and incomplete diagnostics separately. This trial calls the installed lifecycle comparator directly. The proposed release must also pass the full readiness and archive gates on authentic commits.
