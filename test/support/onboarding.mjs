import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function fixture(
  t,
  cli = fileURLToPath(new URL('../../dist/driver/cli.js', import.meta.url)),
  tools = {}
) {
  const cwd = mkdtempSync(join(tmpdir(), 'workspace-discovery-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  git('init', '-q');
  function write(path, text) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
  }
  write('package.json', '{"workspaces":["components/*"]}');
  write('package-lock.json', '{"lockfileVersion":3}');
  for (const id of ['service', 'screen']) {
    write(`components/${id}/package.json`, JSON.stringify({ name: id }));
    write(`components/${id}/tsconfig.json`, '{}');
  }
  write('components/service/src/start.ts', "import {serve as listen} from '@hono/node-server'; listen({});");
  function commit() {
    git('add', '.');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Fixture');
    return git('rev-parse', 'HEAD');
  }
  function run(sha) {
    const result = spawnSync(process.execPath, [cli, 'onboard', '--revision', sha, '--format', 'json'], {
      cwd,
      env: { ...process.env, ...tools },
      encoding: 'utf8'
    });
    return { exit: result.status, report: JSON.parse(result.stdout) };
  }
  return { write, commit, run };
}
