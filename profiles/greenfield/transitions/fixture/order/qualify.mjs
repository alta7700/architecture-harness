import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { verifyPair } from '../../../astro/join.mjs';
import { schemaReceipt } from '../../../start/schema.mjs';
import { commit, git, json, put, read } from '../../../../../scripts/history.mjs';

// Change one source file on a fresh child of the green implementation. Both
// candidates retain the very same protected bindings, manifests and approvals.
function variant(project, implementation, file, edit, message) {
  git(project, 'checkout', '-q', '--detach', implementation);
  const before = read(project, file);
  const after = edit(before);
  assert.notEqual(after, before, 'Control no longer matches ' + file);
  put(project, file, after);
  return commit(project, message);
}

export function qualifyOrder({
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
  const command = plan.shared.find((item) => item.command === 'Orders.place');
  assert.equal(command.proof?.version, 2);
  const reader = command.participants.find((p) => p.owner === 'QuoteCatalog');
  assert.equal(reader.access, 'read');
  assert.deepEqual(reader.reads, ['public.item_prices', 'public.item_stops']);
  assert.ok(command.recovery.claim.site && command.recovery.claim.lookupSite);
  json(receipts, 'order-plan.json', plan);
  const find = (r, mode, branch) => {
    const rows = r.evidence.transactions.observed.filter(
      (row) => row.command === 'Orders.place' && row.mode === mode && row.branch === branch
    );
    assert.equal(rows.length, 1, mode + '/' + branch);
    return rows[0].trace;
  };
  const source = find(report, 'branch', 'placed');
  const other = find(report, 'branch', 'another-attempt');
  assert.notEqual(source.events[1].runId, other.events[1].runId);
  const refused = find(report, 'branch', 'stale-price');
  const recovered = find(report, 'retry', 'stale-price');
  assert.deepEqual(refused.value, { status: 'PRICE_CHANGED' });
  assert.deepEqual(recovered.value, { status: 'ATTEMPT_CLOSED' });
  const altered = [];
  function reject(label, mutate) {
    const copy = structuredClone(report);
    mutate(copy, find(copy, 'branch', 'placed').events);
    // The top-level verdict still asserts a successful check. The join must
    // reject the evidence when reconstructed against its own approved Git plan.
    assert.equal(copy.verdict.exit, 0);
    assert.throws(() => verifyPair(project, base, implementation, app, copy));
    altered.push(label);
  }
  reject('missing statement', (_, events) => events.splice(1, 1));
  reject('duplicate statement', (_, events) => events.splice(1, 0, structuredClone(events[1])));
  reject('reordered statements', (_, events) => {
    [events[1], events[2]] = [events[2], events[1]];
  });
  reject('event from another execution', (_, events) => {
    events[1] = structuredClone(other.events[1]);
  });
  reject('wrong closed replay result', (r) => {
    find(r, 'retry', 'stale-price').value = refused.value;
  });
  reject('missing stored terminal state', (r) => {
    const row = find(r, 'retry', 'placed').events.find((e) => e.recovery);
    delete row.recovery.terminal;
  });
  reject('different stored terminal state', (r) => {
    find(r, 'retry', 'placed').events.find((e) => e.recovery).recovery.terminal.outcome = false;
  });
  reject('pair waiter equals holder', (r) => {
    const edge = find(r, 'race-commit', 'placed').pair.blockers[0];
    edge.blocked = edge.holder;
  });
  reject('pair session detached from barrier', (r) => {
    const pair = find(r, 'compatible-readers', 'placed').pair;
    pair.secondBarrier.session = pair.firstBarrier.session;
  });
  reject('missing expiry transaction', (r) => {
    find(r, 'late', 'placed').events = [];
  });
  reject('expiry fact from another stage', (r) => {
    const { expiry } = find(r, 'late', 'placed');
    expiry.during.quote = expiry.after.quote;
  });
  reject('rollback before the reader fault site', (r) => {
    const fault = r.evidence.transactions.observed.find(
      (v) => v.mode === 'fault' && v.faultOwner === 'QuoteCatalog'
    );
    delete fault.trace.events.find((e) => e.fault).fault;
  });
  // Replay a partial worker report. The genuine UPDATE is identifiable even
  // when the command subsequently fails before returning its locked attempt.
  const rows = report.evidence.transactions.observed.filter((row) => row.command === 'Orders.place');
  function replayControl(label, mutate, checkReasons) {
    const changed = structuredClone(rows);
    mutate(changed);
    const replay = spawnSync(
      process.execPath,
      [
        join(checker, 'node_modules/architecture-harness-greenfield-tools/postgres-worker.mjs'),
        'shared-replay'
      ],
      {
        encoding: 'utf8',
        input: JSON.stringify({
          plan: command.proof,
          catalog: report.evidence.transactions.schemaTransition.schema.catalog,
          rows: changed,
          summary: report.evidence.transactions.sharedCommands.find((c) => c.command === 'Orders.place')
        })
      }
    );
    assert.equal(replay.status, 2, replay.stderr);
    const reasons = JSON.parse(replay.stderr.trim().replace(/^Transaction replay failed: /, ''));
    assert.ok(reasons.gaps.length, label);
    checkReasons(reasons);
    altered.push(label);
  }
  const traceOf = (rows, mode, branch) => rows.find((r) => r.mode === mode && r.branch === branch).trace;
  replayControl(
    'known write retained after worker failure',
    (rows) => {
      const partial = traceOf(rows, 'retry', 'placed');
      const insert = partial.events.find((e) => e.claim);
      const updated = source.events.find((e) => e.command === 'UPDATE');
      partial.events = [
        ...partial.events.slice(0, insert.dispatch),
        {
          ...structuredClone(updated),
          runId: insert.runId,
          dispatch: insert.dispatch + 1,
          completed: insert.completed + 1
        }
      ];
      partial.failure = 'Interrupted before the attempt lookup';
      delete partial.value;
    },
    ({ gaps, blocking }) => {
      assert.ok(gaps.some((g) => g.reason.includes('Interrupted before the attempt lookup')));
      assert.ok(blocking.some((b) => b.reason.includes('business write')));
    }
  );
  for (const [mode, side] of [
    ['branch', null],
    ['race-rollback', 'second']
  ]) {
    replayControl(
      'interrupted fresh claim key in ' + mode,
      (rows) => {
        const row = traceOf(rows, mode, 'stale-price');
        const run = side ? row[side] : row;
        const insert = run.events.find((e) => e.claim);
        insert.claim.parameterMatches = false;
        run.events = run.events.slice(0, insert.dispatch);
        run.failure = 'Interrupted after the fresh claim';
        delete run.value;
      },
      ({ blocking }) => {
        assert.ok(blocking.some((b) => b.reason === 'Unexpected claim key'));
        assert.ok(!blocking.some((b) => b.reason.includes('row count')));
      }
    );
  }
  replayControl(
    'foreign event in a paired trace',
    (rows) => {
      const pair = traceOf(rows, 'race-commit', 'placed');
      pair.second.events.push(structuredClone(source.events.find((e) => e.command === 'UPDATE')));
    },
    ({ gaps, blocking }) => {
      assert.ok(gaps.some((g) => g.reason.includes('mismatched statement')));
      assert.deepEqual(blocking, []);
    }
  );
  const wrongReplay = variant(
    project,
    implementation,
    'apps/api/src/modules/orders/public.ts',
    (s) => s.replace("return { status: 'ATTEMPT_CLOSED' }", "return { status: 'PRICE_CHANGED' }"),
    'Return the initial refusal for a committed closed attempt'
  );
  const drift = variant(
    project,
    implementation,
    'apps/api/src/modules/orders/repository.ts',
    (s) => '\n' + s,
    'Move the claim and lookup away from the approved statement sites'
  );
  for (const [head, expected] of [
    [wrongReplay, 1],
    [drift, 2]
  ]) {
    const result = run('check', base, head, change, project, expected);
    const ids = [...result.verdict.blocking, ...result.verdict.incomplete];
    assert.ok(
      ids.some((id) => id.startsWith('UOW-01')),
      'Expected a UOW-01 verdict: ' + ids
    );
  }
  git(project, 'checkout', '-q', '--detach', implementation);
  json(receipts, 'order-controls.json', {
    base,
    implementation,
    wrongReplay,
    drift,
    rejectedByJoin: altered,
    exits: { accepted: report.verdict.exit, wrongReplay: 1, missingSites: 2 }
  });
}
