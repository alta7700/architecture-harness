import { navigationRequired } from './navigation-proof.mjs';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  chmodSync,
  chownSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, matchesGlob, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    ...Object.fromEntries(
      ['project', 'base', 'head', 'report', 'policy', 'upgrade-projection'].map((name) => [name, { type: 'string' }])
    ),
    full: { type: 'boolean' }
  }
});
if (!values.report || !values.project)
  throw Error('Supply --project PATH --base SHA --head SHA --report PATH');
const project = resolve(values.project);
const reportFile = resolve(values.report);
const scratch = mkdtempSync(join(tmpdir(), 'harness-nx-'));
const cwd = join(scratch, 'consumer');
const isolated = process.env.HARNESS_TASK_UID !== undefined;
const taskHome = isolated ? join(scratch, 'task-home') : scratch;
const { base, head } = values;
const acceptedPolicy = values.policy ?? base;
let navigationEnabled = false;
const report = {
  base,
  head,
  policy: acceptedPolicy,
  policyMismatches: [],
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
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'safe.directory',
  GIT_CONFIG_VALUE_0: project,
  npm_config_cache: process.env.npm_config_cache ?? join(process.env.HOME, '.npm')
};
for (const name of [
  'DATABASE_URL',
  'MIGRATION_TEST_ADMIN_URL',
  'PLAYWRIGHT_BROWSERS_PATH',
  'WORKSHOP_BROWSER_MODULE',
  'TMPDIR',
  'SystemRoot'
])
  if (process.env[name]) env[name] = process.env[name];
const taskEnv = { ...env };
function writableDirectory(path) {
  mkdirSync(path, { recursive: true });
  chownSync(path, 1000, 1000);
  chmodSync(path, 0o700);
}
function setTaskScratch(path) {
  Object.assign(taskEnv, {
    HOME: path,
    TMPDIR: path,
    npm_config_cache: join(path, 'npm-cache'),
    NX_CACHE_DIRECTORY: join(path, 'nx-cache'),
    NX_WORKSPACE_DATA_DIRECTORY: join(path, 'nx-data'),
    NX_NATIVE_FILE_CACHE_DIRECTORY: join(path, 'nx-native')
  });
}
function configureTaskUser() {
  if (!isolated) return;
  if (process.platform !== 'linux' || process.getuid() !== 0 || process.env.HARNESS_TASK_UID !== '1000') {
    throw Error('HARNESS_TASK_UID requires Linux root orchestration and task uid/gid 1000');
  }
  chmodSync(scratch, 0o711);
  writableDirectory(taskHome);
  setTaskScratch(taskHome);
  Object.assign(taskEnv, {
    PATH: dirname(process.execPath) + ':/usr/local/bin:/usr/bin:/bin',
    npm_config_userconfig: '/dev/null',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'safe.directory',
    GIT_CONFIG_VALUE_0: cwd,
    NX_CACHE_PROJECT_GRAPH: 'false'
  });
}
function command(file, args, dir = cwd) {
  const taskProcess = file === 'npm' || file === process.execPath;
  const asTaskUser = isolated && taskProcess;
  const executable = asTaskUser ? '/usr/bin/setpriv' : file;
  const argv = asTaskUser
    ? ['--reuid=1000', '--regid=1000', '--clear-groups', '--no-new-privs', file, ...args]
    : args;
  const result = spawnSync(executable, argv, {
    cwd: dir,
    env: taskProcess ? taskEnv : env,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  });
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
async function run() {
  configureTaskUser();
  if (env.DATABASE_URL) {
    const db = new URL(env.DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(db.protocol) || !/^\/[A-Za-z0-9_]+_test$/.test(db.pathname))
      throw Error('Supply a disposable PostgreSQL _test database');
  }
  revision(head);
  report.tree = git('rev-parse', `${head}^{tree}`);
  revision(base);
  if (acceptedPolicy !== base) revision(acceptedPolicy);
  const { usesSchemaPlan, schemaReceipt } = await import(
    existsSync('/kit-start/schema.mjs') && isolated ? '/kit-start/schema.mjs' : '../../start/schema.mjs'
  );
  let resolved;
  if (usesSchemaPlan(project, acceptedPolicy)) {
    if (acceptedPolicy !== base) throw Error('Schema verification requires the trusted comparison base');
    resolved = schemaReceipt('observe', project, base, head);
    report.schema = resolved.schema;
    report.database = resolved.observed;
    report.change = resolved.change;
  }
  const policy = resolved?.nx ?? JSON.parse(git('show', `${acceptedPolicy}:.architecture/nx-tasks.json`));
  if (
    policy.schemaVersion !== 1 ||
    !/^[\w-]+$/.test(policy.project) ||
    !/^24\.\d+\.\d+$/.test(policy.nxVersion) ||
    !policy.targets?.length ||
    new Set(policy.targets).size !== policy.targets.length ||
    !policy.targets.every((name) => /^[\w-]+$/.test(name))
  )
    throw Error('Incomplete accepted task inventory');
  const navigation = resolved?.navigation;
  navigationEnabled = Boolean(navigation);
  if (navigation && (!policy.targets.includes(navigation.contract.target) || policy.storefrontEvidenceTarget === navigation.contract.target))
    throw Error('navigation-target');
  const ids = policy.targets.map((name) => policy.project + ':' + name);
  const task = (id, reason) => ({ id, reason, status: 'pending', exit: null });
  report.tasks = ids.map((id) => task(id, 'Full accepted inventory'));
  const merge = command('git', ['merge-base', '--all', base, head], project);
  if (merge.code === 0 && /^[a-f0-9]{40}$/.test(merge.out.trim())) report.mergeBase = merge.out.trim();
  function changedPaths(from, to) {
    const result = command('git', ['diff', '--no-renames', '--name-only', '-z', from, to], project);
    if (result.code !== 0) throw Error('Cannot compare the exact input trees');
    return nul(result.out);
  }
  const protectedPaths = (from) =>
    changedPaths(from, head).filter((file) => policyPath(file, policy.protectedInputs));
  report.changedFiles = report.mergeBase ? changedPaths(report.mergeBase, head) : [];
  report.protectedChanges = protectedPaths(base);
  report.policyMismatches =
    acceptedPolicy === base ? report.protectedChanges : protectedPaths(acceptedPolicy);
  if (resolved)
    report.policyMismatches = report.policyMismatches.filter(
      (file) => !resolved.approvedPaths.includes(file)
    );
  if (values['upgrade-projection']) {
    // This file is mounted read-only by the verified upgrade supervisor after
    // independently reconstructing O. Ordinary application jobs never supply it.
    if (!isolated || !values.full || acceptedPolicy !== base || resolved)
      throw Error('Unexpected upgrade projection outside historical full verification');
    const projection = JSON.parse(readFileSync(values['upgrade-projection']));
    if (projection.base !== base || projection.origin !== head ||
        JSON.stringify([...projection.files].sort()) !== JSON.stringify([...report.changedFiles].sort()))
      throw Error('Upgrade projection differs from the event tree');
    report.policyMismatches = report.policyMismatches.filter(file => !projection.files.includes(file));
    report.upgradeOrigin = head;
  }
  if (report.policyMismatches.length)
    throw Error(
      'Candidate differs from the accepted verification policy: ' + report.policyMismatches.join(', ')
    );
  const entries = nul(git('ls-tree', '-rz', head));
  if (entries.some((line) => !/^100(?:644|755) blob /.test(line)))
    throw Error('This profile requires regular committed files');
  const files = entries.map((row) => row.slice(row.indexOf('\t') + 1));
  const unclassified = report.changedFiles.filter(
    (file) => !match(file, [...policy.affectedPaths, ...policy.documentation])
  );
  const inputs = report.changedFiles.filter((file) => !match(file, policy.documentation));
  const navScope=navigation && {base,head,tree:report.tree,workspace:navigation.workspace,contractSha256:navigation.contractSha256,
    effectivePolicySha256:resolved.schema.effectivePolicySha256};
  const requireNavigation=navigation && navigationRequired(navigation.contract,report.changedFiles,policy.documentation,
    values.full || base===head || !report.mergeBase || Boolean(resolved?.schema.transition));
  const uncached = navigationEnabled || isolated || Boolean(resolved && (values.full || resolved.schema.transition));
  report.uncached = uncached;
  let fallback =
    values.full || resolved?.schema.transition || (navigationEnabled && base===head)
      ? 'Complete application requested for the candidate tree'
      : report.protectedChanges.length
        ? 'Protected settings changed since the comparison base and match the accepted policy revision'
        : !report.mergeBase
          ? 'Comparison history has no unique merge base'
          : unclassified.length
            ? 'Shared or unclassified inputs: ' + unclassified.join(', ')
            : '';
  if (!fallback && inputs.length === 0 && !requireNavigation) {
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
  const manifests = files.filter((path) => basename(path) === 'package.json');
  if (isolated) {
    for (const manifest of manifests) writableDirectory(join(cwd, dirname(manifest), 'node_modules'));
  }
  checked('npm', ['ci', '--include=dev', '--ignore-scripts', '--prefer-offline', '--no-fund', '--no-audit']);
  if (isolated) {
    // Seal the installed toolchain and source before any project target executes.
    checked('chown', ['-hR', '0:0', cwd]);
    checked('chmod', ['-R', 'go-w,a+rX', cwd]);
    for (const manifest of manifests) {
      const directory = join(cwd, dirname(manifest));
      writableDirectory(join(directory, 'node_modules/.vite-temp'));
      if (manifest !== 'package.json') writableDirectory(join(directory, 'dist'));
      const pkg = JSON.parse(readFileSync(join(cwd, manifest), 'utf8'));
      if (policy.storefrontEvidenceTarget && (pkg.dependencies?.astro || pkg.devDependencies?.astro)) {
        for (const cache of ['.astro', 'node_modules/.astro', 'node_modules/.vite'])
          writableDirectory(join(directory, cache));
      }
    }
    checked(process.execPath, [
      '-e',
      `
      const fs=require('node:fs');
      if(process.getuid()!==1000 || process.getgid()!==1000) process.exit(1);
      for(const path of process.argv.slice(1)) {
        try { fs.accessSync(path,fs.constants.W_OK); process.exit(1); } catch(error) { if(error.code!=='EACCES') throw error; }
      }`,
      'project.json',
      'package.json',
      'node_modules/nx/package.json'
    ]);
    report.taskUid = 1000;
  }
  const nxPackage = JSON.parse(readFileSync(join(cwd, 'node_modules/nx/package.json')));
  const nx = join(cwd, 'node_modules/nx', nxPackage.bin.nx);
  const version = nxPackage.version;
  if (version !== policy.nxVersion) throw Error('Installed Nx differs from the accepted pin');
  report.nx = version;
  const definition = JSON.parse(checked(process.execPath, [nx, 'show', 'project', policy.project, '--json']));
  for (const name of policy.targets)
    if (!Object.hasOwn(definition.targets, name)) throw Error('Required target unavailable: ' + name);
  const targets = ['-t', ...policy.targets, '--projects=' + policy.project];
  const graphFile = join(taskHome, 'task-graph.json');
  let graph;
  let reasons = {};
  if (!fallback) {
    const range = ['affected', ...targets, '--base=' + report.mergeBase, '--head=' + head];
    const reasonFile = join(taskHome, 'selection.json');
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
  if (requireNavigation && !fallback && !Object.hasOwn(graph.tasks,policy.project+':'+navigation.contract.target)) {
    // Ask Nx for this target and its prerequisites while retaining its normal
    // affected selection for every other workspace task.
    checked(process.execPath,[nx,'run',policy.project+':'+navigation.contract.target,'--graph='+graphFile]);
    const requiredGraph=JSON.parse(readFileSync(graphFile)).tasks;
    if(!Object.hasOwn(requiredGraph.tasks,policy.project+':'+navigation.contract.target)) throw Error('navigation-target');
    Object.assign(graph.tasks,requiredGraph.tasks);
    Object.assign(graph.dependencies,requiredGraph.dependencies);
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
    if (isolated) {
      const targetScratch = mkdtempSync(join(scratch, 'target-'));
      writableDirectory(targetScratch);
      setTaskScratch(targetScratch);
    }
    const publicPage =
      policy.storefrontEvidenceTarget && t.id === policy.project + ':' + policy.storefrontEvidenceTarget;
    let proofDir;
    if (publicPage) {
      proofDir = mkdtempSync(join(scratch, 'storefront-'));
      if (isolated) writableDirectory(proofDir);
      taskEnv.ASTRO_REPORT = join(proofDir, 'receipt.json');
      taskEnv.ASTRO_ARTIFACT = join(proofDir, 'site');
    }
    const isNavigation=navigation && t.id === policy.project+':'+navigation.contract.target;
    if(isNavigation) {
      const { freshBuild }=await import('./navigation-target.mjs');
      freshBuild(cwd,navigation.contract.build,files,isolated);
    }
    const result = command(process.execPath, [
      nx,
      'run',
      t.id,
      '--excludeTaskDependencies',
      '--outputStyle=static',
      ...(uncached ? ['--skipNxCache'] : [])
    ]);
    if (publicPage) {
      delete taskEnv.ASTRO_REPORT;
      delete taskEnv.ASTRO_ARTIFACT;
      if (result.code === 0) {
        const receipt = JSON.parse(readFileSync(join(proofDir, 'receipt.json')));
        const { artifactDigest } = await import('./artifact.mjs');
        if (receipt.artifactSha256 !== artifactDigest(join(proofDir, 'site')))
          throw Error('Served storefront artifact digest mismatch');
        const output = reportFile + '.site';
        if (existsSync(output)) throw Error('Choose a new storefront artifact output');
        cpSync(join(proofDir, 'site'), output, { recursive: true });
        report.storefront = receipt;
      }
    }
    t.exit = result.code;
    t.status =
      result.code === 0
        ? !isolated && /\[(?:local|existing outputs match the) cache\]/i.test(result.out)
          ? 'cached'
          : 'passed'
        : 'failed';
    if(isNavigation) {
      const {collectNavigation}=await import('./navigation-target.mjs');
      report.navigation=await collectNavigation({binding:navigation,scope:navScope,cwd,output:reportFile+'.admin',
        browserModule:env.WORKSHOP_BROWSER_MODULE,env:{...taskEnv,HARNESS_NAV_USER:process.env.HARNESS_NAV_USER,
          HARNESS_NAV_PASSWORD:process.env.HARNESS_NAV_PASSWORD},isolated});
      t.buildExit=result.code;
      t.exit=report.navigation.exit || (result.code===0?0:1);
      t.status=t.exit===0?'passed':'failed';
    }
    if (result.code !== 0 && !navigationEnabled) t.diagnostic = (result.out + result.err).replaceAll(cwd, '<project>').slice(-4000);
    console.log(t.id, t.status);
  }
  if((requireNavigation || navigation && fallback) && !report.navigation) {
    const {missingNavigation}=await import('./navigation-target.mjs');
    report.navigation=missingNavigation(navigation,navScope);
    report.verdict.exit=2;
    return;
  }
  report.verdict.exit = report.navigation?.exit === 2 ? 2 : report.tasks.every((t) => ['passed', 'cached'].includes(t.status)) ? 0 : 1;
}
try {
  await run();
} catch (error) {
  report.verdict.diagnostic = navigationEnabled ? 'navigation-worker-incomplete' : error.message;
} finally {
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(dirname(reportFile), { recursive: true });
  writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
}
console.log(`Application ${base}..${head}: ${report.mode}, exit ${report.verdict.exit}`);
if (report.verdict.diagnostic) console.error(report.verdict.diagnostic);
process.exitCode = report.verdict.exit;
