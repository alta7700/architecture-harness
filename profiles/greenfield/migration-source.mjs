import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  cpSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export function exerciseSource(project, binding, target, scratch, observe) {
  const copy = join(scratch, 'project');
  cpSync(project, copy, {
    recursive: true,
    filter: (path) => !['.git', 'node_modules', 'dist', 'artifacts'].includes(basename(path))
  });
  const deps = realpathSync(join(project, 'node_modules'));
  symlinkSync(deps, join(copy, 'node_modules'), 'dir');
  const source = realpathSync(resolve(copy, binding.source));
  const inside = relative(realpathSync(copy), source);
  if (!inside || inside === '..' || inside.startsWith('..' + sep))
    throw Error('Migration source must be inside the project');

  const require = createRequire(join(project, 'package.json'));
  const entry =
    binding.tool === 'dbmate' ? join(deps, 'dbmate', 'dist', 'cli.js') : require.resolve(binding.tool);
  const trace = join(scratch, 'tool-load');
  const observer = new URL('./observe-loader.mjs', import.meta.url).href;
  const run = (cwd) =>
    spawnSync('npm', ['run', binding.script], {
      cwd,
      encoding: 'utf8',
      timeout: 30000,
      env: {
        ...process.env,
        [binding.targetEnv]: target,
        NODE_OPTIONS: [process.env.NODE_OPTIONS, '--import=' + observer].filter(Boolean).join(' '),
        HARNESS_MIGRATION_ENTRY: pathToFileURL(realpathSync(entry)).href,
        HARNESS_MIGRATION_TRACE: trace
      }
    });
  function runSuccessfully(cwd) {
    writeFileSync(trace, '');
    const result = run(cwd);
    if (result.error || result.status !== 0 || readFileSync(trace, 'utf8') !== 'loaded')
      throw Error('Bound migration command failed or did not load the pinned tool');
  }

  // Run predecessors first. Observe a second boundary immediately after the selected file,
  // before a later version could supply a missing application table.
  const order = (name) => {
    const prefix = /^(\d+)[_-]/.exec(name);
    if (!prefix) throw Error('Expected numerically ordered migration files');
    return BigInt(prefix[1]);
  };
  const selected = order(basename(source));
  const files = readdirSync(dirname(source)).filter(
    (name) => /^\d+[_-]/.test(name) && /\.(?:sql|[cm]?[jt]s)$/.test(name)
  );
  let predecessors = false;
  for (const name of files) {
    if (name === basename(source)) continue;
    const position = order(name);
    if (position === selected) throw Error('Ambiguous migration order');
    if (position < selected) predecessors = true;
    else renameSync(join(dirname(source), name), join(scratch, name));
  }
  const original = readFileSync(source);
  if (predecessors) {
    renameSync(source, join(scratch, 'selected'));
    runSuccessfully(copy);
  }
  const before = observe();
  if (before.object || before.versions.includes(binding.history.version))
    throw Error('Bound table or version exists before the declared file');

  const marker = 'harness_probe_' + randomUUID().replaceAll('-', '');
  const sql = 'SELECT * FROM ' + marker + ';';
  if (extname(source) === '.sql') {
    writeFileSync(source, binding.tool === 'dbmate' ? '-- migrate:up\n' + sql + '\n-- migrate:down\n' : sql);
  } else if (['.mjs', '.ts'].includes(extname(source)) && binding.tool === 'node-pg-migrate') {
    writeFileSync(source, `export function up(pgm) { pgm.sql('${sql}'); }\n`);
  } else {
    throw Error('Unsupported migration source format');
  }
  writeFileSync(trace, '');
  const probe = run(copy);
  if (
    probe.error ||
    !probe.status ||
    readFileSync(trace, 'utf8') !== 'loaded' ||
    !(probe.stdout + probe.stderr).includes(marker)
  ) {
    throw Error('Bound command did not exercise the declared migration file and tool');
  }

  const failed = observe();
  if (failed.object || JSON.stringify(failed.versions) !== JSON.stringify(before.versions))
    throw Error('Failed migration left an application table or changed version history');

  writeFileSync(source, original);
  runSuccessfully(copy);
  const after = observe();
  const expected = [...before.versions, binding.history.version].sort();
  if (after.object !== 'r' || JSON.stringify(after.versions.sort()) !== JSON.stringify(expected)) {
    throw Error('Declared migration must create the application table and record its own version');
  }
  runSuccessfully(project);
  const final = observe();
  if (final.object !== 'r' || final.versions.filter((v) => v === binding.history.version).length !== 1)
    throw Error('Missing application table or applied version after running the full release');
}
