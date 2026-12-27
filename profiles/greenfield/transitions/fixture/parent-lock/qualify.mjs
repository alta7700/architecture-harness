import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { qualifyParentPostgres } from './postgres-controls.mjs';
import { verifyPair } from '../../../astro/join.mjs';
import { schemaReceipt } from '../../../start/schema.mjs';
import { commit, git, json, put, read } from '../../../../../scripts/history.mjs';

export async function qualifyParentLocks({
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
  const commands = ['Registry.inspect', 'Registry.review'];
  const plan = schemaReceipt('plan', project, base, implementation, checker);
  const transactions = report.evidence.transactions;
  const catalog = transactions.schemaTransition.schema.catalog;
  const tools = join(checker, 'node_modules/architecture-harness-greenfield-tools');
  const { resolveParentLock, reviewParentLocks } = await import(
    pathToFileURL(join(tools, 'parent-lock.mjs'))
  );
  const { canonicalDigest } = await import(pathToFileURL(join(tools, 'postgres-schema.mjs')));
  const locks = transactions.parentLocks;
  assert.deepEqual(locks.map((r) => r.command).sort(), commands);
  const sites = new Set();
  const qualified = [];
  const selected = plan.shared.filter((c) => commands.includes(c.command));

  for (const id of commands) {
    const command = plan.shared.find((item) => item.command === id);
    const recipe = command.proof.recipe.shared;
    assert.equal(command.proof?.version, 2);
    assert.equal(recipe.recovery.claim, undefined);
    assert.ok(!Object.hasOwn(recipe.observations, recipe.parentLock.table));
    sites.add(recipe.parentLock.site);
    const lock = locks.find((r) => r.command === id);
    const replay = await reviewParentLocks(command.proof, catalog, [lock]);
    assert.deepEqual([replay.blocking, replay.gaps], [[], []]);
    assert.match(replay.identity, /^[a-f0-9]{64}$/);
    qualified.push(await resolveParentLock({ ...command.proof, catalog }));
    assert.deepEqual(lock.acl.facts.withheld, { role: 'probe', code: '42501' });
    assert.deepEqual(lock.acl.facts.restored, { role: 'probe', code: '00000' });
    assert.deepEqual(
      lock.trials.map((t) => t.order),
      ['AB', 'BA']
    );
    for (const t of lock.trials) {
      assert.equal(t.parent.before.facts.count, 1);
      assert.equal(t.parent.after.facts.rowDigest, t.parent.before.facts.rowDigest);
      assert.equal(t.parent.after.facts.role, 'probe_reader');
      assert.deepEqual(t.trace.first.value, recipe.parentLock.orders[t.order].first);
      assert.deepEqual(t.trace.second.value, { status: 'STALE' });
      assert.deepEqual(t.after, recipe.parentLock.orders[t.order].state);
      const barrier = t.trace.pair;
      assert.ok(barrier.separateBackends && barrier.waited);
      const edge = barrier.blockers.find(
        (e) => e.blocked === barrier.secondBarrier.session && e.holder === barrier.firstBarrier.session
      );
      assert.equal(edge?.dispatch, barrier.secondBarrier.dispatch);
    }
    const pair = transactions.observed.find((row) => row.command === id && row.mode === 'compatible-readers');
    assert.deepEqual(pair.trace.first.value, { status: 'RECORDED', key: 'req-a' });
    assert.deepEqual(pair.trace.second.value, { status: 'RECORDED', key: 'req-c' });
    assert.ok(pair.trace.pair.separateBackends);
    assert.deepEqual(
      pair.after['public.desk_revisions'].map((r) => r.desk_id),
      ['west', 'east']
    );
  }
  assert.equal(sites.size, 2);

  const changed = [];
  const { verifyObservedPrivileges } = await import(pathToFileURL(join(tools, 'transaction-fixtures.mjs')));
  const verifyGrant = (role, object, privilege) =>
    verifyObservedPrivileges({
      inventory: { commands: selected.map((c) => c.proof.command) },
      probes: { commands: Object.fromEntries(selected.map((c) => [c.command, c.proof.recipe])) },
      schema: transactions.schemaTransition.schema,
      ownership: selected[0].proof.ownership,
      observed: transactions.observed.filter((r) => commands.includes(r.command)),
      verifiedParentLocks: qualified,
      expectedPrivileges: [{ role, object, privilege }]
    });
  await verifyGrant('probe', 'column:public.desks.desk_id', 'UPDATE');
  for (const [label, role, object] of [
    ['unrelated column grant', 'probe', 'column:public.desks.caption'],
    ['whole-table grant', 'probe', 'table:public.desks'],
    ['observer write grant', 'probe_reader', 'column:public.desks.desk_id']
  ]) {
    await assert.rejects(verifyGrant(role, object, 'UPDATE'), /lacks an observed command/, label);
    changed.push(label);
  }

  const second = plan.shared.find((c) => c.command === 'Registry.review').proof;
  function parentEvent(trial, side) {
    return trial.trace[side].events.find((e) => e.sql === second.recipe.shared.parentLock.sql);
  }
  function reseal(receipt) {
    const { digest: previous, ...facts } = receipt;
    receipt.digest = canonicalDigest(facts);
    assert.notEqual(previous, receipt.digest);
  }
  function changedParent(trial, mutate) {
    mutate(trial.parent.after.facts);
    reseal(trial.parent.after);
  }
  async function reject(label, mutate, classification) {
    const evidence = structuredClone(locks.find((lock) => lock.command === 'Registry.review'));
    mutate(evidence.trials[0], evidence);
    const checked = await reviewParentLocks(second, catalog, [evidence]);
    assert.ok(checked[classification].length, label + ': ' + JSON.stringify(checked));
    changed.push(label);
  }
  await reject(
    'wrong role for the locking read',
    (t) => {
      parentEvent(t, 'second').parentLock.role = 'probe_reader';
    },
    'gaps'
  );
  await reject(
    'wrong returned parent key',
    (t) => {
      parentEvent(t, 'first').parentLock.rowMatches = false;
    },
    'gaps'
  );
  await reject(
    'wrong supplied parent key',
    (t) => {
      parentEvent(t, 'second').parentLock.parameterMatches = false;
    },
    'gaps'
  );
  await reject(
    'ordinary SELECT at the waiter site',
    (t) => {
      parentEvent(t, 'second').sql = 'SELECT desk_id FROM public.desks WHERE desk_id = $1';
    },
    'gaps'
  );
  await reject(
    'missing public operation frame',
    (t) => {
      const event = parentEvent(t, 'first');
      const before = event.locations.length;
      event.locations = event.locations.filter(
        (l) => !l.startsWith('apps/api/src/modules/registry/public.ts:')
      );
      assert.ok(event.locations.length < before);
    },
    'gaps'
  );
  await reject(
    'wait at another statement',
    (t) => {
      t.trace.pair.blockers[0].dispatch += 1;
    },
    'gaps'
  );
  await reject(
    'unrelated blocking session',
    (t) => {
      t.trace.pair.blockers[0].holder = 'unrelated';
    },
    'gaps'
  );
  await reject(
    'blocking observation from the reverse arrival order',
    (t, e) => {
      t.trace.pair.blockers[0] = structuredClone(e.trials[1].trace.pair.blockers[0]);
    },
    'gaps'
  );
  await reject(
    'missing waiter',
    (t) => {
      t.trace.pair.waited = false;
    },
    'gaps'
  );
  await reject(
    'missing acquisition order',
    (_, e) => {
      e.trials.pop();
    },
    'gaps'
  );
  await reject(
    'observation from another order',
    (t, e) => {
      t.parent.before = e.trials[1].parent.before;
    },
    'gaps'
  );
  await reject(
    'missing full-row digest',
    (t) =>
      changedParent(t, (f) => {
        delete f.rowDigest;
      }),
    'gaps'
  );
  await reject(
    'changed non-key parent contents',
    (t) =>
      changedParent(t, (f) => {
        f.rowDigest = '1'.repeat(64);
      }),
    'blocking'
  );
  await reject(
    'removed parent',
    (t) =>
      changedParent(t, (f) => {
        f.count = 0;
        f.rowDigest = null;
        f.keyMatches = null;
      }),
    'blocking'
  );
  await reject(
    'per-request outcome changed',
    (t) => {
      t.trace.second.value = t.trace.first.value;
    },
    'blocking'
  );
  await reject(
    'rolled back successful append',
    (t) => {
      const end = t.trace.first.events.at(-1);
      assert.equal(end.command, 'COMMIT');
      end.command = 'ROLLBACK';
      end.sql = 'ROLLBACK';
    },
    'blocking'
  );
  await reject(
    'unattributed append on successful side',
    (t) => {
      const append = t.trace.first.events.find((event) => event.command === 'INSERT');
      assert.ok(append);
      append.locations = [];
    },
    'gaps'
  );
  await reject(
    'wrong recorded revision',
    (t) => {
      t.after['public.desk_revisions'][0].version += 1;
    },
    'blocking'
  );
  await reject(
    'redundant column grant',
    (_, e) => {
      e.acl.facts.withheld.code = '00000';
      reseal(e.acl);
    },
    'gaps'
  );

  const partial = structuredClone(locks.find((lock) => lock.command === 'Registry.review'));
  partial.trials[0].trace.pair.blockers = [];
  partial.trials[0].trace.second.value = { status: 'RECORDED', key: 'req-b' };
  const evidence = await reviewParentLocks(second, catalog, [partial]);
  assert.ok(evidence.gaps.some((item) => item.reason.includes('pg_blocking_pids')));
  assert.ok(evidence.blocking.some((item) => item.reason.includes('Wrong result')));
  changed.push('confirmed wrong result retained alongside incomplete wait');

  // Run the independent join on the submitted capture, including reports still declaring exit 0.
  for (const [label, edit] of [
    ['one command omitted', (rows) => rows.splice(1, 1)],
    [
      'wait borrowed from another command',
      (rows) => {
        rows[1].trials[0].trace = structuredClone(rows[0].trials[0].trace);
      }
    ],
    [
      'wrong result alongside missing wait',
      (rows) => {
        rows[1].trials[0].trace.pair.blockers = [];
        rows[1].trials[0].trace.second.value = { status: 'RECORDED', key: 'req-b' };
      }
    ]
  ]) {
    const copy = structuredClone(report);
    edit(copy.evidence.transactions.parentLocks);
    assert.equal(copy.verdict.exit, 0);
    assert.throws(() => verifyPair(project, base, implementation, app, copy), undefined, label);
    changed.push(label);
  }

  const mixed = structuredClone(report);
  const independent = mixed.evidence.transactions;
  independent.sharedCommands = independent.sharedCommands.filter((c) => c.command !== 'Registry.inspect');
  const review = independent.parentLocks.find((p) => p.command === 'Registry.review');
  review.trials[0].trace.second.value = { status: 'RECORDED', key: 'req-b' };
  assert.equal(mixed.verdict.exit, 0);
  assert.throws(
    () => verifyPair(project, base, implementation, app, mixed),
    (error) => {
      assert.equal(error.exitCode, 2);
      assert.match(error.message, /Shared transaction inventory/);
      assert.match(error.message, /Wrong result for parent invocation/);
      return true;
    }
  );
  changed.push('join retains a wrong result when another command lacks its summary');

  // The SQL and both reviewed sites stay in the source tree. Only the second public port
  // stops invoking its locking read, while the first command still takes the same lock.
  const path = 'apps/api/src/modules/registry/public.ts';
  const originalBranch = git(project, 'rev-parse', '--abbrev-ref', 'HEAD');
  assert.equal(git(project, 'rev-parse', 'HEAD'), implementation);
  git(project, 'checkout', '-q', '--detach', implementation);
  const original = read(project, path);
  const start = original.indexOf('export function bindReview(');
  assert.ok(start > 0);
  const variant =
    original.slice(0, start) +
    original
      .slice(start)
      .replace('return await repository.lock(desk);', 'return (await repository.latest(desk)) >= 0;');
  assert.notEqual(variant, original);
  put(project, path, variant);
  const missingLock = commit(project, 'Read the latest revision without locking in the review port');
  const incomplete = run('check', base, missingLock, change, project, 2);
  assert.ok(
    incomplete.verdict.incomplete.some(
      (item) => item.startsWith('Registry.review') && item.includes('barrier')
    ),
    JSON.stringify(incomplete.verdict)
  );
  const healthy = incomplete.evidence.transactions.parentLocks.find(
    (row) => row.command === 'Registry.inspect'
  );
  assert.ok(healthy.trials.length === 2 && healthy.trials.every((row) => row.trace.pair.waited === true));
  if (originalBranch === 'HEAD') git(project, 'checkout', '-q', '--detach', implementation);
  else git(project, 'checkout', '-q', originalBranch);
  assert.equal(git(project, 'rev-parse', 'HEAD'), implementation);
  const databaseControls = await qualifyParentPostgres(checker);
  json(receipts, 'parent-lock-controls.json', {
    databaseControls,
    base,
    implementation,
    change,
    accepted: commands,
    rejected: changed,
    missingLock
  });
}
