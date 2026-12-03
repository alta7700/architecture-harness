import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const fixture = dirname(fileURLToPath(import.meta.url));
const kit = resolve(fixture, '../../profiles/greenfield/start');
const refs = JSON.parse(readFileSync(join(fixture, 'checkpoints.json'), 'utf8'));
const dest = resolve(process.argv[2] ?? '');
const checker = process.env.HARNESS_CHECKER;
assert(process.argv.length === 3 && checker, 'Supply a new output directory and export HARNESS_CHECKER');
const db = new URL(process.env.HARNESS_POSTGRES_URL);
assert(['postgres:', 'postgresql:'].includes(db.protocol) && /^\/[A-Za-z0-9_]+_test$/.test(db.pathname),
  'Use a fresh disposable PostgreSQL _test database');
mkdirSync(dest);
const project = join(dest, 'project');
const reports = join(dest, 'reports');
mkdirSync(reports);
const env = { ...process.env, DATABASE_URL: db.href };
const archive = join(fixture, 'workshop.bundle');
assert.equal(createHash('sha256').update(readFileSync(archive)).digest('hex'), refs.bundleSha256);
function run(command, args, cwd = project) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, command + ' ' + args.join(' '));
}
run('git', ['clone', '--quiet', '--branch', 'main', archive, project], dest);
run('git', ['bundle', 'verify', archive]);
run('git', ['fsck', '--no-dangling']);
const rows = [];
const dist = resolve(checker, 'node_modules/architecture-harness/dist');
const { portableReport } = await import(pathToFileURL(join(dist, 'driver/lifecycle.js')));
const { digest } = await import(pathToFileURL(join(dist, 'core/public.js')));
function check(label, stage, base, head, exit) {
  const args = [join(kit, 'run.mjs'), stage, '--project', project, '--checker', checker, '--head', head];
  if (base) args.push('--base', base);
  const output = spawnSync(process.execPath, args, { cwd: project, env, encoding: 'utf8', maxBuffer: 96 * 1024 * 1024 });
  assert.ifError(output.error);
  writeFileSync(join(reports, label + '.json'), output.stdout);
  if (output.stderr) process.stderr.write(output.stderr);
  const report = JSON.parse(output.stdout);
  assert.equal(output.status, exit, label + ': ' + JSON.stringify(report.verdict ?? report.gaps));
  const row = { label, stage, base, head, exit };
  if (stage !== 'onboard') {
    assert.equal(report.verdict.exit, exit);
    assert.notEqual(report.stage, 'preparation', 'Expected evidence from installed checker: ' + label);
    if (report.input) {
      assert.equal(report.input.baseCommit, base);
      assert.equal(report.input.headCommit, head);
    }
    if (report.input && report.evidence?.graph) row.reportSha256 = digest(portableReport(report));
  }
  rows.push(row);
  console.log(label, exit);
  return report;
}

assert(check('brief', 'onboard', null, refs.brief, 2).gaps.some(gap => gap.includes('package.json')));
const candidates = check('discovery', 'onboard', null, refs.application, 0).candidates;
assert.equal(candidates.backend.length, 1);
assert.equal(candidates.react.length, 1);
run('git', ['checkout', '--quiet', '--detach', refs.approval]);
run('npm', ['ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund']);
run(process.execPath, [join(kit, 'migrate.mjs')]);
run('git', ['checkout', '--quiet', '--detach', refs.application]);
run('npm', ['test']);
assert(check('unadopted', 'baseline', refs.origin, refs.origin, 2).verdict.incomplete.some(gap => gap.includes('adoption.json')));
const baseline = check('baseline', 'baseline', refs.adoption, refs.adoption, 0);
assert.deepEqual([...new Set(baseline.required.map(row => row.rule))].sort(),
  ['APR-01', 'BUD-01', 'DEP-01', 'EVD-01', 'OWN-01', 'UOW-01']);
check('apply', 'apply', refs.approval, refs.approval, 0);

run('git', ['checkout', '--quiet', '--detach', refs.implementation]);
run('npm', ['run', 'contracts', '--', '--check']);
run('npm', ['run', 'build']);
run('npm', ['test']);
if (process.env.WORKSHOP_BROWSER_MODULE) run(process.execPath, ['--test', 'test/desk.browser.mjs']);
check('implementation', 'check', refs.approval, refs.implementation, 0);
const foreign = check('foreign', 'check', refs.approval, refs.foreign, 1);
assert(foreign.evidence.ownership.blocking.some(w => w.actor === 'Repairs' && w.table === 'equipment.devices' && w.owner === 'Equipment'));
assert.deepEqual(foreign.verdict.incomplete, []);
const unresolved = check('unknown', 'check', refs.approval, refs.unknown, 2);
assert(unresolved.evidence.ownership.gaps.some(w => w.actor === null && w.table === 'repairs.tickets' && w.reason.includes('actor or table owner')));

const hosted = JSON.parse(readFileSync(join(fixture, 'hosted.json'), 'utf8'));
assert.deepEqual(hosted.map(receipt => receipt.case), ['implementation', 'foreign', 'unknown']);
for (const receipt of hosted) {
  const local = rows.find(row => row.label === receipt.case);
  assert.deepEqual([local.base, local.head, local.exit, local.reportSha256],
    [receipt.base, receipt.head, receipt.exit, receipt.portableReportSha256], 'Hosted evidence: ' + receipt.case);
}

check('review', 'accept-readiness', refs.approval, refs.review, 0);
const pending = check('before-model', 'archive', refs.approval, refs.archiveWithoutModel, 2);
assert(pending.verdict.incomplete.some(gap => gap.includes('model-sync.json')));
check('model', 'archive', refs.approval, refs.locator, 0);
check('archive', 'archive', refs.approval, refs.archive, 0);
run('git', ['checkout', '--quiet', '--detach', refs.archive]);
run('openspec', ['validate', '--all', '--strict']);
writeFileSync(join(reports, 'summary.json'), JSON.stringify(rows, null, 2) + '\n');
