import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';

const historical = new Set([
  '7cf05a25588643a894a562ae9a52cb348cf24f7f',
  '75b4867551e5727e25f4a28e24689c24993922dd'
]);
function git(project, ...args) {
  return execFileSync('git', ['--no-replace-objects', ...args], { cwd: project, encoding: 'utf8' });
}
export function usesSchemaPlan(project, base) {
  const path = '.architecture/runner.json';
  if (!git(project, 'ls-tree', base, '--', path).trim()) return false;
  return !historical.has(JSON.parse(git(project, 'show', base + ':' + path)).producer.revision);
}
export function schemaReceipt(stage, project, base, head, checker = process.env.HARNESS_CHECKER) {
  if (!checker) throw Error('A separately installed base-pinned checker is required for schema verification');
  checker = resolve(checker);
  const pin = JSON.parse(git(project, 'show', base + ':.architecture/runner.json'));
  if (!isDeepStrictEqual(pin, JSON.parse(readFileSync(join(checker, 'runner.json')))))
    throw Error('The checker installation differs from the target-side distribution');
  return JSON.parse(
    execFileSync(
      process.execPath,
      [
        join(checker, 'node_modules/architecture-harness/dist/driver/cli.js'),
        'schema',
        stage,
        '--base',
        base,
        '--head',
        head,
        '--format',
        'json'
      ],
      {
        cwd: project,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
        env: {
          ...process.env,
          GIT_NO_REPLACE_OBJECTS: '1',
          HARNESS_GREENFIELD_TOOLS: join(checker, 'node_modules/architecture-harness-greenfield-tools')
        }
      }
    )
  );
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [stage, project, base, head, checker] = process.argv.slice(2);
  if (stage === 'mode') console.log(usesSchemaPlan(project, base) ? 'verified' : 'historical');
  else console.log(JSON.stringify(schemaReceipt(stage, project, base, head, checker)));
}
