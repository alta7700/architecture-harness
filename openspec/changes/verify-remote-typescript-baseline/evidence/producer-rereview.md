# Independent re-review of the first corrected kit

**Changes required in D3.** I reviewed producer `35e2250800b29df7859bc8a773c1cdd6632ae3ed` and kit `96ac33f49f8eb0c867335743e4275493a590f536` against base `79ee0e8dbce625c89d3ec0ae0c7912e3329140d9` and design `24d4552821b5017e54c540580d5b49d2152fe71f`. The only difference between producer and kit is the versioned pair manifest. The five initially reported cases now have passing controls.

## Remaining finding

These are two independent inputs to the installed `inspectWriteSites`. Both declarations use the virtual compiler's known PostgreSQL client type. Both send a real database capability beside an ordinary HTTP filter. Each returned zero gaps.

```ts
import type { PoolClient } from 'pg';
declare const db: PoolClient;
declare function send(v: unknown): void;

const nested: object = db;
const p = { nested };
send({ query: { from: 'ok' }, nested: p.nested });
```

In the second input replace the last three statements with the following.

```ts
let nested: object = {};
nested = db;
send({ query: { from: 'ok' }, nested });
```

The first selection reaches a shorthand declaration that the property walker skips. The second follows the variable initializer alone. Restore capability evidence for the shorthand binding and follow later writes or leave an incomplete result for unstable provenance. Keep the existing safe URL filter and real request schema controls.

## Independent installation and checks

Using Git 2.54.0, Node 24.18.0 and npm 11.16.0 I verified the tested inputs against the kit, ran `git diff --check 79ee0e8 96ac33f`, and installed in a new directory using `npm_config_offline=true node profiles/greenfield/start/setup.mjs install-remote-baseline "$CHECKER"`. The first attempt lacked write access to npm's cache. The authorized offline retry succeeded. I recomputed both archive SHA-256 digests and read the installed fingerprints.

| Input | SHA-256 |
| --- | --- |
| Driver archive | `dbd923d454277566047bca9ca039a67795d0c69f2db35d0a8d8878602f96ffd0` |
| Tools archive | `e740265b91a15867918bbe31c1f25caaa01a6359846ea3f26ea93861af5f86b2` |
| Installed runner | `b9d899166768f5a2e0aac715c9f024b4a3ef874bb75a8d05c084eb7828b8bd40` |
| Toolchain | `5fbf2a5f7a68f73bc8ee4df67cd16020e985d04a9b36f17999dc87e29829407a` |
| Toolchain lock | `09b6ee229b35b82e26956dddf67994dca689f5673f2f490e7a4f442fcbce4c17` |

The following command passed 49/49. Twelve additional installed database handle probes covering the original regression also passed.

```sh
BASELINE_TOOLS="$CHECKER/node_modules/architecture-harness-greenfield-tools" \
BASELINE_DRIVER="$CHECKER/node_modules/architecture-harness/dist/driver/greenfield.js" \
node --test profiles/greenfield/test/remote-baseline/*.test.mjs
```

The first image inspection now enforces equality with the build ID. The detached database path requires the full container ID before reusing it for SQL commands. A simulated unavailable ID failed without fallback. A changed daemon blocked the next worker and unconfirmed cleanup retained the run label. Four malformed detached identities were rejected.

The single-owner observer accepted 0 and 1 and rejected ten invalid strings. Shared SQL uses one statement snapshot. An independent double mapped three ordered queries to separate table and census results, preserved the run and stage, and rejected nine malformed or incomplete responses. The router alias, invalid array item types and unresolved path-item references all stayed incomplete in the installed tests.

No live engine, external network or downstream project was accessed. The operator's physical run and joins still require review against the final pair.
