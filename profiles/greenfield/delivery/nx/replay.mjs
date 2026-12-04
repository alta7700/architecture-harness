import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

assert.equal(process.argv.length, 3, 'Supply a new rehearsal directory');
const out = resolve(process.argv[2]);
mkdirSync(out);
const reports = join(out, 'reports');
mkdirSync(reports);
const kit = fileURLToPath(new URL('.', import.meta.url));
const project = join(out, 'library');
const url = new URL(process.env.DATABASE_URL);
assert(
  ['postgres:', 'postgresql:'].includes(url.protocol) && /\/[A-Za-z0-9_]+_test$/.test(url.pathname),
  'Supply a disposable PostgreSQL _test database'
);
const env = {
  ...process.env,
  GIT_AUTHOR_DATE: '2026-12-04T00:01:00Z',
  GIT_COMMITTER_DATE: '2026-12-04T00:01:00Z',
  GIT_AUTHOR_NAME: 'Application probe',
  GIT_COMMITTER_NAME: 'Application probe',
  GIT_AUTHOR_EMAIL: 'app@example.invalid',
  GIT_COMMITTER_EMAIL: 'app@example.invalid'
};
function call(program, args, dir = project, code = 0) {
  const child = spawnSync(program, args, { cwd: dir, env, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (child.error) throw child.error;
  if (child.status !== code)
    throw Error(
      `${program} ${args.join(' ')} expected ${code}, got ${child.status}\n${child.stdout}\n${child.stderr}`
    );
  return child.stdout.trim();
}
const git = (...args) => call('git', ['-c', 'commit.gpgSign=false', ...args]);
const { source, base } = JSON.parse(call(process.execPath, [join(kit, 'prepare.mjs'), project], out));
const rows = [];
function start(ref = base) {
  git('switch', '--quiet', '--detach', ref);
}
function save(name) {
  git('add', '--update');
  git('commit', '--quiet', '-m', name);
  return git('rev-parse', 'HEAD');
}
function edit(path, from, to) {
  const file = join(project, path),
    original = readFileSync(file, 'utf8');
  assert(original.includes(from), `Missing fixture in ${path}`);
  writeFileSync(file, original.replace(from, to));
}
function verify(label, b, h, expected, policy) {
  if (h !== '0'.repeat(40)) git('update-ref', 'refs/rehearsal/' + label, h);
  const path = join(reports, label + '.json');
  call(
    process.execPath,
    [
      join(kit, 'run.mjs'),
      '--project',
      project,
      '--base',
      b,
      '--head',
      h,
      '--report',
      path,
      ...(policy ? ['--policy', policy] : [])
    ],
    project,
    expected
  );
  const report = JSON.parse(readFileSync(path));
  assert.equal(report.base, b);
  assert.equal(report.head, h);
  assert.equal(report.policy, policy ?? b);
  assert.equal(report.verdict.exit, expected);
  rows.push({
    label,
    base: b,
    head: h,
    policy: report.policy,
    mode: report.mode,
    exit: expected,
    tasks: report.tasks.map((t) => [t.id, t.status])
  });
  console.log(label, report.mode, expected);
  return report;
}
const id = (name) => 'library-checks:' + name;
function assertTask(r, name, status) {
  assert.equal(r.tasks.find((t) => t.id === id(name))?.status, status, `${name} in ${r.head}`);
}
call('npm', ['ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund']);
call('npm', ['run', 'db:migrate']);
const shelf = 'apps/web/src/ShelfDesk.tsx';
edit(shelf, 'Принять экземпляр\n', 'Принять экземпляр книги\n');
const uiHead = save('Clarify the shelf intake button label');
const ui = verify('ui', base, uiHead, 0);
assertTask(ui, 'ui', 'passed');
assertTask(ui, 'postgres', undefined);
assert.equal(ui.mode, 'affected');
start();
const route = 'apps/api/src/modules/storage/presentation/http/routes.ts';
edit(
  route,
  "{ copyId: id, shelfId: id }).strict(), 'Physical copy moved'",
  "{ copyId: id, destinationId: id }).strict(), 'Physical copy moved'"
);
edit(
  route,
  'if (result.accepted) return c.json(result.copy, 200);',
  'if (result.accepted) return c.json({ copyId: result.copy.copyId, destinationId: result.copy.shelfId }, 200);'
);
const staleHead = save('Expose destinationId in the move receipt without regenerating the client');
const stale = verify('stale-contract', base, staleHead, 1);
assertTask(stale, 'contract', 'failed');
assert(stale.tasks.find((t) => t.id === id('contract')).diagnostic.includes('Stale generated file'));
call('npm', ['run', 'contracts']);
const incompatible = verify(
  'incompatible-caller',
  base,
  save('Regenerate the API without adapting the previous React caller'),
  1
);
assertTask(incompatible, 'contract', 'passed');
assertTask(incompatible, 'web-types', 'failed');
assert(incompatible.tasks.find((t) => t.id === id('web-types')).diagnostic.includes('shelfId'));
start();
writeFileSync(
  join(project, 'shared-conventions.txt'),
  'All application workspaces share these conventions.\n'
);
git('add', 'shared-conventions.txt');
const global = verify('unclassified', base, save('Introduce shared project conventions'), 0);
assert.equal(global.mode, 'full');
assertTask(global, 'postgres', 'passed');
assertTask(global, 'ui', 'passed');
start();
const policy = JSON.parse(readFileSync(join(project, 'project.json')));
delete policy.targets.postgres;
writeFileSync(join(project, 'project.json'), JSON.stringify(policy, null, 2) + '\n');
const changedPolicy = save('Control: omit a suite from the candidate task graph');
assert(verify('protected-graph', base, changedPolicy, 2).protectedChanges.includes('project.json'));
assert(verify('divergent-policy', changedPolicy, uiHead, 2).protectedChanges.includes('project.json'));
writeFileSync(
  join(project, 'shared-conventions.txt'),
  'Trigger full verification on the incomplete configuration.\n'
);
git('add', 'shared-conventions.txt');
const incomplete = verify(
  'incomplete-fallback',
  changedPolicy,
  save('Select a full suite with a missing target'),
  2
);
assert.equal(incomplete.mode, 'full');
assert(incomplete.verdict.diagnostic.includes('Required target unavailable: postgres'));
start();
edit('README.md', '# ', '# Revised ');
assert.equal(verify('documentation', base, save('Clarify the library documentation'), 0).mode, 'none');
const separateRoot = git(
  'commit-tree',
  git('rev-parse', uiHead + '^{tree}'),
  '-m',
  'Control: independent source history with the same accepted task inputs'
);
const disconnected = verify('disconnected-range', base, separateRoot, 0);
assert.equal(disconnected.mergeBase, null);
assert.equal(disconnected.mode, 'full');
assertTask(disconnected, 'postgres', 'passed');
const adopted = verify('newly-adopted-policy', source, uiHead, 0, base);
assert.equal(adopted.mode, 'full');
assert(adopted.protectedChanges.includes('project.json'));
assert.deepEqual(adopted.policyMismatches, []);
assertTask(adopted, 'postgres', 'passed');
assert(
  verify('mismatched-policy', changedPolicy, changedPolicy, 2, base).policyMismatches.includes('project.json')
);
const missing = '0'.repeat(40);
assert.equal(verify('unavailable-base', missing, uiHead, 2).mode, 'full');
assert.equal(verify('unavailable-head', base, missing, 2).tree, null);
writeFileSync(join(out, 'summary.json'), JSON.stringify({ source, base, rows }, null, 2) + '\n');
