import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, matchesGlob, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    ...Object.fromEntries(['project', 'base', 'head', 'report'].map((name) => [name, { type: 'string' }])),
    full: { type: 'boolean' }
  }
});
if (!values.report || !values.project)
  throw Error('Supply --project PATH --base SHA --head SHA --report PATH');
const project = resolve(values.project);
const reportFile = resolve(values.report);
const scratch = mkdtempSync(join(tmpdir(), 'harness-nx-'));
const cwd = join(scratch, 'consumer');
const { base, head } = values;
const report = {
  base,
  head,
  mergeBase: null,
  tree: null,
  mode: 'full',
  changedFiles: [],
  protectedChanges: [],
  tasks: [],
  verdict: { exit: 2 }
};
const env = {
  PATH: process.env.PATH,
  HOME: scratch,
  CI: 'true',
  NX_DAEMON: 'false',
  NX_NO_CLOUD: 'true',
  NX_ISOLATE_PLUGINS: 'false',
  NX_LEGACY_AFFECTED: 'false',
  NX_LOAD_DOT_ENV_FILES: 'false',
  NX_INTERACTIVE: 'false',
  GIT_NO_REPLACE_OBJECTS: '1',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  npm_config_cache: process.env.npm_config_cache ?? join(process.env.HOME, '.npm')
};
for (const name of [
  'DATABASE_URL',
  'MIGRATION_TEST_ADMIN_URL',
  'PLAYWRIGHT_BROWSERS_PATH',
  'TMPDIR',
  'SystemRoot'
])
  if (process.env[name]) env[name] = process.env[name];
function command(file, args, dir = cwd) {
  const result = spawnSync(file, args, { cwd: dir, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  return { code: result.status, out: result.stdout ?? '', err: result.stderr ?? '' };
}
function checked(file, args, dir) {
  const result = command(file, args, dir);
  if (result.code !== 0)
    throw Error(`${file} ${args[0]} failed: ${(result.err || result.out).slice(-1800).trim()}`);
  return result.out.trim();
}
const git = (...args) => checked('git', args, project);
const nul = (text) => text.split('\0').filter(Boolean);
const match = (file, patterns) => patterns.some((pattern) => matchesGlob(file, pattern));
function policyPath(file, extra) {
  const name = basename(file);
  return (
    [
      'package.json',
      'package-lock.json',
      'npm-shrinkwrap.json',
      'nx.json',
      'project.json',
      '.gitignore',
      '.gitattributes',
      '.gitmodules',
      '.npmrc',
      '.nxignore',
      '.yarnrc.yml',
      '.pnp.cjs',
      'pnpm-workspace.yaml'
    ].includes(name) ||
    /^tsconfig.*\.json$/.test(name) ||
    /^\.env(?:$|\.)/.test(name) ||
    /^[\w.-]+\.config\.[cm]?[jt]s$/.test(name) ||
    file.startsWith('.nx/') ||
    file.startsWith('.github/') ||
    file === '.architecture/delivery.json' ||
    file === '.architecture/nx-tasks.json' ||
    match(file, extra)
  );
}
function revision(sha) {
  if (!/^[a-f0-9]{40}$/.test(sha ?? '') || git('cat-file', '-t', sha) !== 'commit')
    throw Error('Full committed revision unavailable: ' + sha);
}
function run() {
  if (env.DATABASE_URL) {
    const db = new URL(env.DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(db.protocol) || !/^\/[A-Za-z0-9_]+_test$/.test(db.pathname))
      throw Error('Supply a disposable PostgreSQL _test database');
  }
  revision(head);
  report.tree = git('rev-parse', `${head}^{tree}`);
  revision(base);
  const policy = JSON.parse(git('show', `${base}:.architecture/nx-tasks.json`));
  if (
    policy.schemaVersion !== 1 ||
    !/^[\w-]+$/.test(policy.project) ||
    !/^24\.\d+\.\d+$/.test(policy.nxVersion) ||
    !policy.targets?.length ||
    new Set(policy.targets).size !== policy.targets.length ||
    !policy.targets.every((name) => /^[\w-]+$/.test(name))
  )
    throw Error('Incomplete accepted task inventory');
  const ids = policy.targets.map((name) => policy.project + ':' + name);
  const task = (id, reason) => ({ id, reason, status: 'pending', exit: null });
  report.tasks = ids.map((id) => task(id, 'Full accepted inventory'));
  const merge = command('git', ['merge-base', '--all', base, head], project);
  if (merge.code === 0 && /^[a-f0-9]{40}$/.test(merge.out.trim())) report.mergeBase = merge.out.trim();
  function paths(a, b) {
    return nul(commandCheckedDiff(a, b));
  }
  function commandCheckedDiff(a, b) {
    const result = command('git', ['diff', '--no-renames', '--name-only', '-z', a, b], project);
    if (result.code !== 0) throw Error('Cannot compare the exact input trees');
    return result.out;
  }
  report.changedFiles = report.mergeBase ? paths(report.mergeBase, head) : [];
  report.protectedChanges = paths(base, head).filter((file) => policyPath(file, policy.protectedInputs));
  if (report.protectedChanges.length)
    throw Error(
      'Candidate differs from the accepted verification policy: ' + report.protectedChanges.join(', ')
    );
  const entries = nul(git('ls-tree', '-rz', head));
  if (entries.some((line) => !/^100(?:644|755) blob /.test(line)))
    throw Error('This profile requires regular committed files');
  const files = entries.map((row) => row.slice(row.indexOf('\t') + 1));
  const unclassified = report.changedFiles.filter(
    (file) => !match(file, [...policy.affectedPaths, ...policy.documentation])
  );
  const inputs = report.changedFiles.filter((file) => !match(file, policy.documentation));
  let fallback = values.full
    ? 'Complete application requested for the candidate tree'
    : !report.mergeBase
      ? 'Comparison history has no unique merge base'
      : unclassified.length
        ? 'Shared or unclassified inputs: ' + unclassified.join(', ')
        : '';
  if (!fallback && inputs.length === 0) {
    report.mode = 'none';
    report.tasks = [];
    report.reason = report.changedFiles.length
      ? 'All changed paths match reviewed documentation inputs'
      : 'Identical application inputs in the compared revisions';
    report.verdict.exit = 0;
    return;
  }
  for (const [target, patterns] of Object.entries(policy.requiredFiles)) {
    for (const pattern of patterns)
      if (!files.some((file) => matchesGlob(file, pattern)))
        throw Error('Required suite unavailable: ' + target + ' ' + pattern);
  }
  // Fetch exact objects, including PR heads outside the default branches. The temporary clone has no origin credentials or user hooks.
  checked('git', ['init', '--quiet', cwd], scratch);
  checked('git', ['fetch', '--quiet', '--no-tags', project, head, base]);
  checked('git', ['-c', 'advice.detachedHead=false', 'checkout', '--quiet', '--detach', head]);
  if (checked('git', ['rev-parse', 'HEAD^{tree}']) !== report.tree) throw Error('Checkout tree mismatch');
  checked('npm', ['ci', '--include=dev', '--ignore-scripts', '--prefer-offline', '--no-fund', '--no-audit']);
  const nxPackage = JSON.parse(readFileSync(join(cwd, 'node_modules/nx/package.json')));
  const nx = join(cwd, 'node_modules/nx', nxPackage.bin.nx);
  const version = nxPackage.version;
  if (version !== policy.nxVersion) throw Error('Installed Nx differs from the accepted pin');
  report.nx = version;
  const definition = JSON.parse(checked(process.execPath, [nx, 'show', 'project', policy.project, '--json']));
  for (const name of policy.targets)
    if (!Object.hasOwn(definition.targets, name)) throw Error('Required target unavailable: ' + name);
  const targets = ['-t', ...policy.targets, '--projects=' + policy.project];
  const graphFile = join(scratch, 'task-graph.json');
  let graph;
  let reasons = {};
  if (!fallback) {
    const range = ['affected', ...targets, '--base=' + report.mergeBase, '--head=' + head];
    const reasonFile = join(scratch, 'selection.json');
    const selection = command(process.execPath, [nx, ...range, '--graph=' + graphFile]);
    const why = command(process.execPath, [nx, ...range, '--explain=' + reasonFile]);
    if (selection.code === 0 && why.code === 0 && existsSync(graphFile) && existsSync(reasonFile)) {
      graph = JSON.parse(readFileSync(graphFile)).tasks;
      const details = JSON.parse(readFileSync(reasonFile));
      reasons = { ...details.upstream, ...details.affected };
    }
    const covered = new Set(
      Object.values(reasons)
        .flat()
        .map((r) => r.file)
    );
    if (!graph || !Object.keys(graph.tasks).length || inputs.some((file) => !covered.has(file)))
      fallback = 'Nx could not establish affected tasks for every changed application input';
  }
  if (fallback) {
    checked(process.execPath, [nx, 'run-many', ...targets, '--graph=' + graphFile]);
    graph = JSON.parse(readFileSync(graphFile)).tasks;
    for (const id of ids) if (!Object.hasOwn(graph.tasks, id)) throw Error('Full selection omitted ' + id);
  }
  report.mode = fallback ? 'full' : 'affected';
  report.reason = fallback || 'Nx 24 compared committed changes with task inputs and dependencies';
  const selected = Object.keys(graph.tasks).sort();
  if (selected.some((id) => !ids.includes(id)))
    throw Error('Task graph contains a task outside the accepted inventory');
  const dependenciesOf = (id) => (graph.dependencies[id] ?? []).map((dep) => dep.id);
  const ordered = [];
  function visit(id, visiting = new Set()) {
    if (ordered.includes(id)) return;
    if (visiting.has(id)) throw Error('Cyclic task dependencies: ' + id);
    for (const dep of dependenciesOf(id)) visit(dep, new Set([...visiting, id]));
    ordered.push(id);
  }
  selected.forEach((id) => visit(id));
  report.tasks = ordered.map((id) =>
    task(
      id,
      fallback ||
        reasons[id] ||
        'Prerequisite of ' + ordered.filter((other) => dependenciesOf(other).includes(id)).join(', ')
    )
  );
  const byId = new Map(report.tasks.map((t) => [t.id, t]));
  for (const t of report.tasks) {
    const dependencies = dependenciesOf(t.id);
    if (dependencies.some((dep) => !['passed', 'cached'].includes(byId.get(dep)?.status))) {
      t.status = 'blocked';
      continue;
    }
    const result = command(process.execPath, [
      nx,
      'run',
      t.id,
      '--excludeTaskDependencies',
      '--outputStyle=static'
    ]);
    t.exit = result.code;
    t.status =
      result.code === 0
        ? /\[(?:local|existing outputs match the) cache\]/i.test(result.out)
          ? 'cached'
          : 'passed'
        : 'failed';
    if (result.code !== 0) t.diagnostic = (result.out + result.err).replaceAll(cwd, '<project>').slice(-4000);
    console.log(t.id, t.status);
  }
  report.verdict.exit = report.tasks.every((t) => ['passed', 'cached'].includes(t.status)) ? 0 : 1;
}
try {
  run();
} catch (error) {
  report.verdict.diagnostic = error.message;
} finally {
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(dirname(reportFile), { recursive: true });
  writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
}
console.log(`Application ${base}..${head}: ${report.mode}, exit ${report.verdict.exit}`);
if (report.verdict.diagnostic) console.error(report.verdict.diagnostic);
process.exitCode = report.verdict.exit;
