import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';
import * as parser from '@typescript-eslint/parser';

export interface Dependency {
  module: string;
  resolved: string;
  couldNotResolve: boolean;
  coreModule: boolean;
  dependencyTypes: string[];
}
export interface Module {
  source: string;
  dependencies: Dependency[];
}
export function cruise(dir: string, roots: string[], configDir: string) {
  const bin = fileURLToPath(
    new URL('../../bin/dependency-cruiser.mjs', import.meta.resolve('dependency-cruiser'))
  );
  const config = join(configDir, 'graph.json');
  writeFileSync(
    config,
    JSON.stringify({
      options: {
        tsPreCompilationDeps: 'specify',
        tsConfig: { fileName: 'tsconfig.json' },
        doNotFollow: { path: 'node_modules' }
      }
    })
  );
  const command = ['depcruise', '--config', '<runner>/graph.json', '--output-type', 'json', ...roots];
  const run = spawnSync(process.execPath, [bin, '--config', config, ...command.slice(3)], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  });
  const normalize = (text: string) => text.replaceAll(dir, '<snapshot>').replaceAll(configDir, '<runner>');
  const stdout = normalize(run.stdout ?? ''),
    stderr = normalize(run.stderr ?? '');
  let modules: Module[] = [];
  const unresolved: string[] = [];
  try {
    const raw = JSON.parse(stdout);
    if (
      !Array.isArray(raw.modules) ||
      !raw.modules.every(
        (m: Module) =>
          typeof m.source === 'string' &&
          Array.isArray(m.dependencies) &&
          m.dependencies.every(
            (d) =>
              typeof d.module === 'string' &&
              typeof d.resolved === 'string' &&
              Array.isArray(d.dependencyTypes)
          )
      )
    )
      throw Error();
    modules = raw.modules;
  } catch {
    unresolved.push('Malformed dependency-cruiser report');
  }
  const rawExit = run.status ?? 2;
  if (rawExit !== 0)
    unresolved.push('dependency-cruiser failed: ' + (stderr || run.error?.message || rawExit));
  return { modules, command, rawExit, unresolved, raw: { stdout, stderr } };
}
export function complexity(file: string, code: string) {
  const lint = new Linter({ configType: 'flat' });
  const messages = lint.verify(
    code,
    [
      {
        files: ['**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}'],
        languageOptions: { parser },
        rules: { complexity: ['error', { max: 0, variant: 'classic' }] },
        linterOptions: { noInlineConfig: true }
      }
    ],
    { filename: file, allowInlineConfig: false }
  );
  const points: { location: string; value: number }[] = [],
    unresolved: string[] = [];
  for (const m of messages) {
    const match = m.ruleId === 'complexity' && m.message.match(/ has a complexity of (\d+)\./);
    if (match) points.push({ location: file + ':' + m.line + ':' + m.column, value: Number(match[1]) });
    else unresolved.push(file + ': ' + m.message);
  }
  return { points, unresolved, messages };
}
