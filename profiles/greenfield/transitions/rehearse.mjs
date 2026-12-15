import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { orderTrial } from './fixture/order/trial.mjs';
import { qualifyOrder } from './fixture/order/qualify.mjs';
import { parentLockTrial } from './fixture/parent-lock/trial.mjs';
import { qualifyParentLocks } from './fixture/parent-lock/qualify.mjs';
import { compositeReceiptTrial, receiptTrial } from './fixture/receipt/trial.mjs';
import { qualifyReceipt } from './fixture/receipt/qualify.mjs';
import { literalTrial, mixedTrial } from './literal-review-trials.mjs';
import { makeProject } from './project.mjs';
import { closeTransition } from './history.mjs';
import { verifyPair } from '../astro/join.mjs';
import { schemaReceipt } from '../start/schema.mjs';
import { git, json, root } from '../../../scripts/history.mjs';

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    checker: { type: 'string' },
    scenario: { type: 'string', default: 'enrollment' },
    'prepare-only': { type: 'boolean' }
  }
});
const trials = {
  order: orderTrial,
  'parent-lock': parentLockTrial,
  receipt: receiptTrial,
  'composite-receipt': compositeReceiptTrial,
  'reviewed-receipt': compositeReceiptTrial,
  'reviewed-literal': literalTrial,
  'mixed-review': mixedTrial,
  enrollment: undefined
};
assert.ok(Object.hasOwn(trials, values.scenario), 'Unknown trial scenario');
const trial = trials[values.scenario];
const checker = resolve(values.checker),
  out = resolve(values.out),
  project = join(out, 'consumer'),
  receipts = join(out, 'receipts');
const runRoot = join(checker, 'node_modules/architecture-harness/dist/driver/cli.js');
const connection = new URL(process.env.HARNESS_POSTGRES_URL);
assert.match(connection.pathname, /^\/[a-zA-Z0-9_]+_test$/);
const admin = (sql) => execFileSync('psql', [connection.href, '-Xqw', '-v', 'ON_ERROR_STOP=1', '-c', sql]);
const dbs = [];
function database(label) {
  const name = 'harness_' + label + '_' + randomBytes(6).toString('hex') + '_test';
  admin('CREATE DATABASE ' + name + ' TEMPLATE template0');
  dbs.push(name);
  const target = new URL(connection);
  target.pathname = '/' + name;
  return target.href;
}
mkdirSync(receipts, { recursive: true });
process.env.HARNESS_CHECKER = checker;
process.env.HARNESS_GREENFIELD_TOOLS = join(checker, 'node_modules/architecture-harness-greenfield-tools');
function run(stage, base, head, change, directory = project, expectedExit = 0) {
  const args = stage === 'baseline' || stage === 'check' ? ['check'] : ['gate', stage];
  args.push('--base', base, '--head', head, '--format', 'json');
  if (change) args.push('--change', change);
  const result = spawnSync(process.execPath, [runRoot, ...args], {
    cwd: directory,
    encoding: 'utf8',
    maxBuffer: 96 * 1024 * 1024
  });
  const report = JSON.parse(result.stdout);
  json(receipts, stage + '-' + head + '.json', report);
  assert.equal(report.verdict.exit, result.status);
  assert.equal(
    result.status,
    expectedExit,
    JSON.stringify(report.verdict) + ' ' + result.stderr.slice(-2500)
  );
  return report;
}
function application(base, head, directory, full = false) {
  process.env.HARNESS_POSTGRES_URL = database('application');
  schemaReceipt('prepare', directory, base, head);
  const path = join(receipts, 'application-' + head + '.json');
  const app = spawnSync(
    process.execPath,
    [
      join(root, 'profiles/greenfield/delivery/nx/run.mjs'),
      '--project',
      directory,
      '--base',
      base,
      '--head',
      head,
      '--report',
      path,
      ...(full ? ['--full'] : [])
    ],
    { encoding: 'utf8', env: { ...process.env, DATABASE_URL: process.env.HARNESS_POSTGRES_URL } }
  );
  const report = JSON.parse(readFileSync(path));
  assert.equal(
    app.status,
    0,
    JSON.stringify(report.tasks.filter((t) => t.status !== 'passed')) +
      ' ' +
      JSON.stringify(report.diagnostic)
  );
  return report;
}
function enrollmentControls(app, report, base, implementation) {
  for (const [label, mutate] of Object.entries({
    'wrong history': (v) => {
      v.database.applied = [];
    },
    'wrong policy': (v) => {
      v.schema.effectivePolicySha256 = '0'.repeat(64);
    },
    'wrong migration': (v) => {
      v.schema.migration.ordered.pop();
    },
    'wrong origin': (v) => {
      v.schema.origin = implementation;
    },
    'wrong transition': (v) => {
      v.schema.transition.manifestSha256 = '0'.repeat(64);
    },
    'cached task': (v) => {
      v.tasks[0].status = 'cached';
    },
    'missing task': (v) => {
      v.tasks.pop();
    }
  })) {
    const wrong = structuredClone(app);
    mutate(wrong);
    assert.throws(() => verifyPair(project, base, implementation, wrong, report), undefined, label);
  }
  const wrongPair = structuredClone([app, report]);
  wrongPair[0].database.appliedOrder.reverse();
  wrongPair[1].evidence.database.appliedOrder.reverse();
  assert.throws(() => verifyPair(project, base, implementation, ...wrongPair));
  for (const mutate of [
    (r) => r.evidence.transactions.sharedCommands[0].participants.pop(),
    (r) => {
      r.evidence.transactions.sharedCommands[0].recoveries[0].rowMatches = false;
    },
    (r) => {
      r.evidence.migrationQualification.rollback.retained = {};
    }
  ]) {
    const wrong = structuredClone(report);
    mutate(wrong);
    assert.throws(() => verifyPair(project, base, implementation, app, wrong));
  }
}
async function rehearse() {
  let inputs;
  const stateFile = join(out, 'history.json');
  if (!existsSync(stateFile)) {
    inputs = await makeProject({
      project,
      checker,
      designDatabase: database('design'),
      trial
    });
    json(out, 'history.json', inputs);
  } else inputs = JSON.parse(readFileSync(stateFile));
  const { baseline, authorization, implementation } = inputs;
  const { base, change } = authorization;
  assert.equal(change, trial?.change ?? 'confirm-enrollment');
  if (!values['prepare-only']) {
    const original = database('baseline');
    process.env.HARNESS_POSTGRES_URL = original;
    schemaReceipt('prepare', project, base, base);
    if (!trial) run('baseline', baseline, baseline, null);
    run('baseline', base, base, null);
    if (!trial) run('apply', base, base, change);
    const migrated = database('architecture');
    process.env.HARNESS_POSTGRES_URL = migrated;
    schemaReceipt('prepare', project, base, implementation);
    const report = run('check', base, implementation, change);
    const app = application(base, implementation, project);
    const joined = verifyPair(project, base, implementation, app, report);
    json(receipts, 'candidate-join.json', joined);
    const literalReview = ['reviewed-literal', 'mixed-review'].includes(values.scenario);
    if (trial && values.scenario !== 'reviewed-receipt' && !literalReview) {
      process.env.HARNESS_POSTGRES_URL = migrated;
      const qualify = {
        order: qualifyOrder,
        'parent-lock': qualifyParentLocks,
        receipt: qualifyReceipt,
        'composite-receipt': qualifyReceipt
      };
      await qualify[values.scenario]({ project, checker, base, implementation, change, report, app, run, receipts });
      if (values.scenario !== 'parent-lock') {
        console.log(JSON.stringify({ base, implementation, receipts }));
        return;
      }
    }
    if (!trial) enrollmentControls(app, report, base, implementation);
    process.env.HARNESS_POSTGRES_URL = migrated;
    const ref = 'refs/heads/accepted';
    const warnings = {
      'BUD-01:apps/web/src:max-function-cyclomatic-complexity':
        'The original React desk remains byte-identical across this backend change. Its advisory complexity is recorded on the baseline.'
    };
    const d = await closeTransition(project, {
      authorization,
      implementation,
      checker,
      receipts,
      run: (stage, b, h, c) =>
        stage === 'check' && b === base && h === implementation && c === change
          ? report
          : run(stage, b, h, c),
      ref,
      warnings
    });
    if (values.scenario === 'reviewed-receipt') {
      execFileSync(process.execPath, [
        join(root, 'profiles/greenfield/transitions/fixture/receipt/readiness.mjs'),
        checker, receipts, base, implementation, change
      ], { cwd: project, stdio: 'inherit' });
    }
    if (literalReview) {
      execFileSync(process.execPath, [
        join(root, 'profiles/greenfield/transitions/literal-review-controls.mjs'),
        checker, receipts, base, implementation, change, values.scenario
      ], { cwd: project, stdio: 'inherit' });
    }
    // Exercise target-side admission in a clean, independent bare checkout.
    const control = join(out, 'control.git');
    execFileSync('git', ['clone', '-q', '--bare', project, control]);
    git(control, 'update-ref', ref, base);
    process.env.HARNESS_POSTGRES_URL = database('adoption');
    schemaReceipt('prepare', control, d.decision, d.decision);
    const newBase = run('baseline', d.decision, d.decision, null, control);
    json(receipts, 'baseline.json', newBase);
    process.env.HARNESS_POSTGRES_URL = database('replay');
    schemaReceipt('prepare', control, d.decision, d.decision);
    json(receipts, 'replay.json', run('baseline', d.decision, d.decision, null, control));
    const full = application(d.decision, d.decision, control, true);
    json(receipts, 'application.json', full);
    json(receipts, 'joined.json', verifyPair(control, d.decision, d.decision, full, newBase));
    json(out, 'target-grant.json', d.authorization);
    const auth = join(out, 'target-grant.json');
    const adoptArgs = [
      runRoot, 'adopt', '--base', base, '--pre-archive', d.preArchive, '--archive', d.archive,
      '--decision', d.decision, '--change', change, '--ref', ref, '--authorization', auth,
      '--format', 'json'
    ];
    const adoptOptions = {
      cwd: control,
      encoding: 'utf8',
      env: {
        ...process.env,
        HARNESS_TARGET_AUTHORIZATION_SHA256: createHash('sha256').update(readFileSync(auth)).digest('hex')
      }
    };
    if (values.scenario === 'reviewed-receipt') {
      const { checkAdoptionControls } = await import('./fixture/receipt/adoption-controls.mjs');
      checkAdoptionControls(receipts, adoptArgs, adoptOptions);
      assert.equal(git(control, 'rev-parse', ref), base);
    }
    if (values.scenario === 'reviewed-literal') {
      const { checkLiteralAdoption } = await import('./literal-review-adoption.mjs');
      checkLiteralAdoption(receipts, adoptArgs, adoptOptions);
      assert.equal(git(control, 'rev-parse', ref), base);
    }
    const proof = execFileSync(process.execPath, [...adoptArgs, '--receipts', receipts], adoptOptions);
    json(receipts, 'promoted.json', JSON.parse(proof));
    assert.equal(git(control, 'rev-parse', ref), d.decision);
    console.log(JSON.stringify({ base, implementation, archive: d.archive, decision: d.decision, receipts }));
  }
}
try {
  await rehearse();
} finally {
  for (const name of dbs.reverse()) admin('DROP DATABASE ' + name + ' WITH (FORCE)');
}
