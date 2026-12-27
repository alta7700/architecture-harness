/*
 * Reproduce the 0.4.1 comparison on the Harness repository's public Orders fixture.
 * Node 24, Git, npm, psql, Docker and the release's installed checker are required.
 * Usage: node shared-review-041.mjs /path/to/architecture-harness /path/to/installed/checker
 * The PostgreSQL instance and Git checkout are disposable. No consumer data is read.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';

const [, , checkout, installation] = process.argv;
assert.ok(checkout && installation, 'Supply a Harness checkout and installed checker');
const checker = resolve(installation);
const producer = '46c8d4c5b84fcb36f5f8fd1711251dc34bc74ebc';
const pin = JSON.parse(readFileSync(join(checker, 'runner.json')));
assert.equal(pin.producer.revision, producer);
const pkg = join(checker, 'node_modules/architecture-harness');
const tools = join(checker, 'node_modules/architecture-harness-greenfield-tools');
const version = JSON.parse(readFileSync(join(pkg, 'package.json'))).version;
assert.equal(version, '0.4.1');
process.env.HARNESS_CHECKER = checker;
process.env.HARNESS_GREENFIELD_TOOLS = tools;
const from = (base, file) => import(pathToFileURL(join(base, file)));
const dir = mkdtempSync(join(tmpdir(), 'harness-v2-comparison-'));
const root = join(dir, 'harness');
execFileSync('git', ['clone', '--quiet', '--no-checkout', resolve(checkout), root]);
execFileSync('git', ['checkout', '--quiet', '--detach', producer], { cwd: root });
execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'], {
  cwd: join(root, 'examples/library'), stdio: 'pipe'
});
const { makeProject } = await from(root, 'profiles/greenfield/transitions/project.mjs');
const { orderTrial } = await from(root, 'profiles/greenfield/transitions/fixture/order/trial.mjs');
const { git, commit } = await from(root, 'scripts/history.mjs');
const { schemaReceipt } = await from(root, 'profiles/greenfield/start/schema.mjs');
const { compareReports } = await from(pkg, 'dist/driver/lifecycle.js');
const { Snapshot } = await from(pkg, 'dist/driver/git.js');
const { replayShared } = await from(tools, 'shared-replay.mjs');
const { canonicalDigest } = await from(tools, 'postgres-schema.mjs');
const image = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
const project = join(dir, 'consumer');
const command = 'Orders.place';
const startingDir = process.cwd();
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const password = randomBytes(18).toString('hex');
let container;

function check(head, base, change) {
  const cmd = join(pkg, 'dist/driver/cli.js');
  const run = spawnSync(process.execPath, [cmd, 'check', '--base', base, '--head', head,
    '--change', change, '--format', 'json'], { cwd: project, encoding: 'utf8', maxBuffer: 96 * 1024 * 1024 });
  if (run.error) throw run.error;
  const report = JSON.parse(run.stdout);
  assert.equal(run.status, 0, JSON.stringify({ verdict: report.verdict, stderr: run.stderr }));
  assert.equal(report.verdict.exit, 0);
  const target = schemaReceipt('plan', project, base, head, checker);
  const plan = target.shared.find(r => r.command === command).proof;
  assert.equal(plan.version, 2);
  assert.equal(plan.recipe.shared.persistedReceipt, undefined);
  const tx = report.evidence.transactions;
  const summary = tx.sharedCommands.find(r => r.command === command);
  const rows = tx.observed.filter(r => r.command === command);
  const catalog = tx.schemaTransition.schema.catalog;
  assert.equal(canonicalDigest({ version: 1, catalog }), target.schema.expected.businessSchemaSha256);
  return { report, request: { plan, catalog, summary, rows } };
}

async function replay(request) {
  try {
    const result = await replayShared(request);
    assert.equal(result.verified, true);
    return { exit: 0, observations: result.observations };
  } catch (error) {
    if (!error.message.startsWith('Transaction replay failed: ')) throw error;
    const diagnostic = JSON.parse(error.message.slice('Transaction replay failed: '.length));
    return { exit: error.exitCode, confirmed: diagnostic.blocking.length > 0, incomplete: diagnostic.gaps.length > 0 };
  }
}

// Diagnostic comparison only. No normalized rows are returned to either verifier.
function literalProjection({ plan, rows }) {
  const result = structuredClone(rows);
  const classes = new Set();
  for (const row of result) {
    const run = canonicalDigest({ version: 2, proofContext: plan.proofContext, id: command,
      mode: row.mode, branch: row.branch, table: row.table ?? null, fault: row.faultOwner ?? null });
    function role(fact, expected, label) {
      assert.equal(fact.runId, expected, 'Unexpected source attribution at ' + label);
      fact.runId = label;
      classes.add(label);
    }
    const trace = row.trace;
    if (trace.pair) {
      for (const side of ['first', 'second'])
        for (const event of trace[side].events) role(event, run + '/' + side, 'paired-' + side);
    } else {
      for (const event of trace.events) role(event, run, 'solo');
      if (row.mode === 'late')
        for (const stage of ['during', 'after'])
          for (const op of Object.keys(plan.recipe.shared.late)) role(trace.expiry[stage][op], run, 'expiry-' + stage);
    }
  }
  return { rows: result, classes: [...classes].sort() };
}

try {
  container = docker('run', '--rm', '-d', '-p', '127.0.0.1::5432', '-e', 'POSTGRES_PASSWORD=' + password, image);
  const port = docker('port', container, '5432/tcp').split(':').at(-1);
  const connection = 'postgresql://postgres:' + password + '@127.0.0.1:' + port + '/';
  for (let i = 0; ; i++) {
    if (spawnSync('psql', [connection + 'postgres', '-XAtqc', 'SELECT 1'], { encoding: 'utf8' }).stdout?.trim() === '1') break;
    assert.ok(i < 100, 'Disposable PostgreSQL did not become ready');
    await delay(150);
  }
  for (const db of ['design_test', 'architecture_test'])
    execFileSync('psql', [connection + 'postgres', '-Xq', '-v', 'ON_ERROR_STOP=1', '-c', 'CREATE DATABASE ' + db + ' TEMPLATE template0']);
  const { authorization: { base, change }, implementation } =
    await makeProject({ project, checker, designDatabase: connection + 'design_test', trial: orderTrial });
  git(project, 'checkout', '--quiet', '--detach', implementation);
  const next = commit(project, 'Record the independent comparison checkpoint');
  assert.notEqual(implementation, next);
  assert.equal(git(project, 'rev-parse', implementation + '^{tree}'), git(project, 'rev-parse', next + '^{tree}'));
  process.env.HARNESS_POSTGRES_URL = connection + 'architecture_test';
  schemaReceipt('prepare', project, base, implementation, checker);
  const left = check(implementation, base, change);
  const right = check(next, base, change);
  process.chdir(project);
  const B = new Snapshot(base), H1 = new Snapshot(implementation), H2 = new Snapshot(next);
  const leftReplay = await replay(left.request), rightReplay = await replay(right.request);
  assert.deepEqual(leftReplay, { exit: 0, observations: 31 });
  assert.deepEqual(rightReplay, leftReplay);
  const comparison = (h, first, second) => {
    const d = compareReports(B, H1, h, change, first, second, false);
    return { exit: d.gaps.length ? 2 : d.blockers.length ? 1 : 0, blockers: d.blockers, gaps: d.gaps,
      persistedReceipts: d.persistedReceipts };
  };
  const identical = comparison(H1, left.report, left.report);
  const reviewedHead = comparison(H2, left.report, right.report);
  assert.equal(identical.exit, 0);
  assert.equal(reviewedHead.exit, 1);
  assert.equal(reviewedHead.persistedReceipts, false);
  assert.deepEqual(reviewedHead.gaps, []);
  const [unbound, submitted] = [left.request, right.request].map(literalProjection);
  assert.deepEqual(unbound, submitted);
  const changedRows = right.request.rows.filter((row, i) => !same(row, left.request.rows[i])).length;
  assert.equal(changedRows, 31);
  const stable = (r) => r.report.evidence.transactions.observed.filter(row => row.command !== command);
  assert.deepEqual(stable(left), stable(right));
  assert.deepEqual(left.request.summary, right.request.summary);
  const branch = (rows) => rows.find(r => r.mode === 'branch' && r.branch === 'placed');
  const missing = structuredClone(right.request);
  delete branch(missing.rows).trace.events[0].runId;
  const wrong = structuredClone(right.request);
  branch(wrong.rows).trace.value = { status: 'REFUSED' };
  const moved = structuredClone(right.request);
  const foreign = left.request.rows;
  const lost = (rs) => rs.find(r => r.mode === 'lost-commit' && r.branch === 'placed');
  lost(moved.rows).trace.events[0] = structuredClone(lost(foreign).trace.events[0]);
  const missingEvidence = await replay(missing), wrongResult = await replay(wrong), otherHeadEvent = await replay(moved);
  assert.ok(missingEvidence.incomplete && otherHeadEvent.incomplete && wrongResult.confirmed);
  const output = {
    version: 1, checker: version, producer, postgresImage: image, command,
    capture: { source: 'Public Harness order fixture, actual installed checks on two separate Git heads with identical trees',
      persistedReceipt: false, proofVersion: 2, claim: true, readParticipant: true },
    individualReplay: { implementation: leftReplay, checkpoint: rightReplay },
    comparison: { sameReport: identical, independentHeads: reviewedHead },
    independentlyMeasured: { changedCommandRows: changedRows, unchangedOtherRows: stable(left).length,
      gitPlanRoleLocations: unbound.classes, allOtherCommandRowFactsEqual: true, summariesEqual: true },
    controls: { wrongPublicResult: wrongResult, missingStatementAttribution: missingEvidence,
      otherHeadStatement: otherHeadEvent },
    scope: 'Controls edit copies of the neutral capture. The comparison calls the installed lifecycle function; a full acceptance/archival ceremony is not part of this fixture.'
  };
  process.stdout.write(JSON.stringify(output, null, 2) + '\n');
} finally {
  process.chdir(startingDir);
  if (container) docker('stop', '-t', '1', container);
  rmSync(dir, { recursive: true, force: true });
}
