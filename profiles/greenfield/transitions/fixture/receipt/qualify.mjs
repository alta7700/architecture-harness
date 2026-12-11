import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { closeSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { verifyPair } from '../../../astro/join.mjs';
import { schemaReceipt } from '../../../start/schema.mjs';
import { commit, git, json, put, read } from '../../../../../scripts/history.mjs';
import { receiptTrial } from './trial.mjs';

const commandName = 'Orders.place';
const shared = receiptTrial.recipe.shared;
const allocation = shared.persistedReceipt.allocation;
const branches = shared.branches.filter((b) => b.kind === 'success');
const rowsOf = (report) => report.evidence.transactions.observed.filter((row) => row.command === commandName);
function single(rows, mode, branch, schedule) {
  const found = rows.filter((r) => r.mode === mode && r.branch === branch && r.schedule === schedule);
  assert.equal(found.length, 1, [mode, branch, schedule].join('/'));
  return found[0];
}
function comparePair(rows, schedule) {
  const pair = single(rows, 'compatible-readers', branches[0].id, schedule);
  assert.deepEqual(pair.after, pair.snapshots.after.tables);
  assert.deepEqual(pair.before, pair.snapshots.before.tables);
  assert.equal(pair.trace.pair.allocation.order, schedule);
  const sequence = pair.trace.pair.allocation.events;
  const sides = schedule === 'AB' ? ['first', 'second'] : ['second', 'first'];
  assert.deepEqual(
    sequence.map((e) => [e.side, e.stage]),
    sides.flatMap((side) => [
      [side, 'before'],
      [side, 'after']
    ])
  );
  for (const point of sequence) {
    const statements = pair.trace[point.side].events;
    const actual = statements.find((e) => e.sql === allocation.sql);
    assert.ok(actual?.locations.includes(allocation.site));
    assert.equal(point.runId, actual.runId);
    assert.equal(point.session, actual.session);
    assert.equal(point.site, allocation.site);
    assert.equal(point.dispatch, actual.dispatch);
  }
  assert.notEqual(sequence[0].session, sequence[2].session);
  const state = pair.after;
  for (const table of Object.keys(shared.empty)) assert.equal(state[table].length, 2, table);
  const numbers = [];
  for (const [index, branch] of branches.entries()) {
    const side = index === 0 ? 'first' : 'second';
    const key = branch.arguments[0];
    const digest = createHash('sha256').update(key, 'utf8').digest('hex');
    const attempts = state['public.order_attempts'].filter((r) => r.attempt_key === digest);
    assert.equal(attempts.length, 1);
    const number = attempts[0].order_number;
    const orderRows = state['public.orders'].filter((r) => r.order_number === number);
    assert.equal(orderRows.length, 1);
    const order = orderRows[0];
    assert.equal(typeof number, 'string');
    assert.equal(BigInt(number).toString(), number);
    assert.equal(order.status, 'PLACED');
    assert.equal(order.amount, 250);
    for (const table of ['public.customer_orders', 'public.deliveries'])
      assert.equal(state[table].filter((r) => r.order_number === number).length, 1);
    const expected = {
      status: 'PLACED',
      receipt: {
        attempt: key,
        number,
        createdAt: new Date(order.created_at).toISOString(),
        status: order.status,
        amount: order.amount
      }
    };
    assert.deepEqual(pair.trace[side].value, expected);
    const retry = single(rows, 'retry', branch.id, schedule);
    assert.deepEqual(retry.trace.value, expected);
    assert.deepEqual(retry.before, state);
    assert.deepEqual(retry.after, state);
    numbers.push(number);
  }
  assert.notEqual(numbers[0], numbers[1]);
}

export function qualifyReceipt({
  project,
  checker,
  base,
  implementation,
  change,
  report,
  app,
  run,
  receipts
}) {
  const plan = schemaReceipt('plan', project, base, implementation, checker);
  const command = plan.shared.find((c) => c.command === commandName);
  assert.equal(command.proof?.version, 3);
  const rows = rowsOf(report);
  for (const schedule of ['AB', 'BA']) comparePair(rows, schedule);
  assert.deepEqual(single(rows, 'branch', 'stale-price').trace.value, { status: 'PRICE_CHANGED' });
  assert.deepEqual(single(rows, 'retry', 'stale-price').trace.value, { status: 'ATTEMPT_CLOSED' });
  json(receipts, 'receipt-plan.json', plan);
  const rejected = [];
  const toolRoot = join(checker, 'node_modules/architecture-harness-greenfield-tools');
  const { canonicalDigest } = createRequire(join(toolRoot, 'package.json'))('./postgres-schema.mjs');
  function observedAfter(row, edit) {
    const snapshot = row.snapshots.after;
    edit(snapshot.tables);
    row.after = structuredClone(snapshot.tables);
    const { digest: _, ...facts } = snapshot;
    snapshot.digest = canonicalDigest(facts);
  }
  function diagnosis(rows, expectedExit) {
    const dir = mkdtempSync(join(tmpdir(), 'receipt-replay-'));
    const path = join(dir, 'input.json');
    let input;
    try {
      writeFileSync(
        path,
        JSON.stringify({
          plan: command.proof,
          catalog: report.evidence.transactions.schemaTransition.schema.catalog,
          rows,
          summary: report.evidence.transactions.sharedCommands.find((c) => c.command === commandName)
        })
      );
      // Reopen at byte zero. A regular descriptor avoids synchronous pipe
      // backpressure between Node's spawnSync and the worker reading stdin.
      input = openSync(path, 'r');
      const output = spawnSync(process.execPath, [join(toolRoot, 'postgres-worker.mjs'), 'shared-replay'], {
        stdio: [input, 'pipe', 'pipe'],
        encoding: 'utf8',
        timeout: 60000,
        maxBuffer: 8 * 1024 * 1024
      });
      if (output.error) throw output.error;
      assert.equal(output.status, expectedExit, output.stderr);
      return JSON.parse(output.stderr.trim().replace(/^Transaction replay failed: /, ''));
    } finally {
      if (input !== undefined) closeSync(input);
      rmSync(dir, { recursive: true, force: true });
    }
  }
  function reject(label, mutate, expectedExit) {
    const copy = structuredClone(report);
    const changed = rowsOf(copy);
    mutate(changed);
    assert.equal(copy.verdict.exit, 0);
    assert.throws(() => verifyPair(project, base, implementation, app, copy), label);
    if (expectedExit) {
      const { blocking, gaps } = diagnosis(changed, expectedExit);
      if (expectedExit === 1) {
        assert.ok(blocking.length, label + ' needs an observed mismatch');
        assert.deepEqual(gaps, []);
      } else {
        assert.ok(gaps.length, label + ' needs a proof gap');
        assert.deepEqual(blocking, []);
      }
      if (['wrong public timestamp', 'second copy of the A-first schedule'].includes(label)) {
        const temp = mkdtempSync(join(tmpdir(), 'receipt-join-'));
        try {
          const reportPath = join(temp, 'observed.json');
          writeFileSync(reportPath, JSON.stringify(copy));
          const joinResult = spawnSync(
            process.execPath,
            [
              fileURLToPath(new URL('../../../astro/join.mjs', import.meta.url)),
              project,
              base,
              implementation,
              join(receipts, 'application-' + implementation + '.json'),
              reportPath
            ],
            { encoding: 'utf8' }
          );
          assert.equal(joinResult.status, expectedExit, joinResult.stderr);
        } finally {
          rmSync(temp, { recursive: true, force: true });
        }
      }
    }
    rejected.push(label);
  }
  const pair = (rows, schedule = 'AB') => single(rows, 'compatible-readers', 'placed', schedule);
  reject(
    'receipt for the other attempt',
    (rows) => {
      const p = pair(rows);
      [p.trace.first.value.receipt, p.trace.second.value.receipt] = [
        p.trace.second.value.receipt,
        p.trace.first.value.receipt
      ];
    },
    1
  );
  reject(
    'wrong public timestamp',
    (rows) => {
      pair(rows).trace.first.value.receipt.createdAt = '2000-01-01T00:00:00.000Z';
    },
    1
  );
  reject(
    'second copy of the A-first schedule',
    (rows) => {
      const ab = pair(rows).trace.pair.allocation;
      pair(rows, 'BA').trace.pair.allocation = { ...structuredClone(ab), order: 'BA' };
    },
    2
  );
  reject('missing independent population', (rows) => {
    delete pair(rows).snapshots.after.census;
  });
  reject(
    'missing prior committed snapshot',
    (rows) => {
      const r = pair(rows);
      delete r.snapshots.after;
      delete r.after;
    },
    2
  );
  reject(
    'missing initial public receipt',
    (rows) => {
      delete pair(rows).trace.first.value;
    },
    2
  );
  reject('snapshot from the other schedule', (rows) => {
    pair(rows).snapshots.after = structuredClone(pair(rows, 'BA').snapshots.after);
  });
  reject('retry detached from the committed population', (rows) => {
    const retry = single(rows, 'retry', 'placed', 'AB');
    retry.snapshots.before = structuredClone(single(rows, 'branch', 'placed').snapshots.after);
    retry.before = structuredClone(retry.snapshots.before.tables);
  });
  reject('legacy literal-only evidence', (rows) => {
    for (const row of rows) delete row.snapshots;
  });
  const lastRetry = (rows) => single(rows, 'retry', 'another-attempt', 'BA');
  reject(
    'persisted creation time changed within the original public millisecond',
    (rows) => {
      const retry = lastRetry(rows);
      observedAfter(retry, (tables) => {
        const order = tables['public.orders'].find(
          (r) => r.order_number === retry.trace.value.receipt.number
        );
        const old = order.created_at;
        const ms = new Date(old).toISOString().slice(0, -1);
        order.created_at = ms + (/001(?:Z|[+-]\d\d:\d\d)$/.test(old) ? '002Z' : '001Z');
        assert.equal(new Date(order.created_at).toISOString(), retry.trace.value.receipt.createdAt);
      });
    },
    1
  );
  reject(
    'retry associates both attempts with the opposite saved orders',
    (rows) => {
      const retry = lastRetry(rows);
      const other = pair(rows, 'BA').trace.first.value.receipt;
      retry.trace.value.receipt = { ...other, attempt: branches[1].arguments[0] };
      observedAfter(retry, (tables) => {
        const [a, b] = tables['public.order_attempts'];
        [a.order_number, b.order_number] = [b.order_number, a.order_number];
      });
    },
    1
  );
  reject(
    'full order inventory contains an unreferenced third order',
    (rows) => {
      observedAfter(lastRetry(rows), (tables) => {
        const orders = tables['public.orders'];
        orders.push({ ...orders[0], order_number: '9223372036854775807' });
      });
    },
    1
  );
  // Ask the installed replay worker to distinguish a known wrong receipt and
  // an independent observation gap. Both findings must survive together.
  const mixed = structuredClone(rows);
  pair(mixed).trace.first.value.receipt.createdAt = '2000-01-01T00:00:00.000Z';
  delete pair(mixed, 'BA').snapshots.after.census;
  const diagnostic = diagnosis(mixed, 2);
  assert.ok(diagnostic.gaps.length, 'incomplete population');
  assert.ok(diagnostic.blocking.length, 'observed wrong public timestamp');
  function control(label, path, original, replacement, expected) {
    git(project, 'checkout', '-q', '--detach', implementation);
    const source = read(project, path);
    assert.equal(source.split(original).length, 2, label);
    put(project, path, source.replace(original, replacement));
    const head = commit(project, label);
    const result = run('check', base, head, change, project, expected);
    const ids = expected === 1 ? result.verdict.blocking : result.verdict.incomplete;
    assert.ok(
      ids.some((id) => id.startsWith('UOW-01')),
      label + ' ' + JSON.stringify(result.verdict)
    );
    return { head, exit: result.verdict.exit };
  }
  try {
    const publicFile = 'apps/api/src/modules/orders/public.ts';
    const repoFile = 'apps/api/src/modules/orders/repository.ts';
    const wrongTime = control(
      'Return the wrong creation time',
      publicFile,
      'createdAt: order.created_at.toISOString()',
      "createdAt: '2000-01-01T00:00:00.000Z'",
      1
    );
    const wrongAmount = control(
      'Persist and return an amount below the approved price',
      publicFile,
      'const order = await ports.save(current.price);',
      'const order = await ports.save(current.price - 1);',
      1
    );
    const missingAllocationSite = control(
      'Move the allocation off its approved source site',
      repoFile,
      '    async save(amount: number)',
      '\n    async save(amount: number)',
      2
    );
    json(receipts, 'receipt-controls.json', {
      base,
      implementation,
      accepted: report.verdict.exit,
      wrongTime,
      wrongAmount,
      missingAllocationSite,
      schedules: ['AB', 'BA'],
      rejectedByJoin: rejected,
      mixed: diagnostic
    });
  } finally {
    git(project, 'checkout', '-q', '--detach', implementation);
  }
}
