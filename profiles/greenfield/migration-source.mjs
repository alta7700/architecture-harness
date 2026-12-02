import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export function exerciseSource(project, binding, target, scratch, checkAfterFailure) {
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
  const marker = 'harness_probe_' + randomUUID().replaceAll('-', '');
  const sql = 'SELECT * FROM ' + marker + ';';
  if (extname(source) === '.sql') {
    writeFileSync(source, binding.tool === 'dbmate' ? '-- migrate:up\n' + sql + '\n-- migrate:down\n' : sql);
  } else if (['.mjs', '.ts'].includes(extname(source)) && binding.tool === 'node-pg-migrate') {
    writeFileSync(source, `export function up(pgm) { pgm.sql('${sql}'); }\n`);
  } else {
    throw Error('Unsupported migration source format');
  }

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
  const probe = run(copy);
  if (probe.error || !probe.status || !existsSync(trace) || !(probe.stdout + probe.stderr).includes(marker)) {
    throw Error('Bound command did not exercise the declared migration file and tool');
  }
  checkAfterFailure();
  writeFileSync(trace, '');
  const real = run(project);
  if (real.error || real.status !== 0 || readFileSync(trace, 'utf8') !== 'loaded')
    throw Error('Bound migration command failed');
}
