import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cli = fileURLToPath(new URL('../dist/driver/cli.js', import.meta.url));
function fixture(t) {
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
      env: {
        ...process.env,
        HARNESS_GREENFIELD_TOOLS: fileURLToPath(new URL('../profiles/greenfield/toolchain', import.meta.url))
      },
      encoding: 'utf8'
    });
    return { exit: result.status, report: JSON.parse(result.stdout) };
  }
  return { write, commit, run };
}

const start = "import {createRoot as mount} from 'react-dom/client'; mount(document.body);";

test('renamed workspaces are discovered at the committed revision and ambiguity is reported', (t) => {
  const { write, commit, run } = fixture(t);
  write('components/screen/src/main.tsx', start);
  const clean = commit();
  write('components/screen/src/preview.tsx', start);
  const original = run(clean);
  assert.equal(original.exit, 0);
  assert.deepEqual(original.report.gaps, []);
  assert.equal(original.report.revision, clean);
  assert.equal(original.report.candidates.backend[0].file, 'components/service/src/start.ts');
  assert.equal(original.report.candidates.react[0].file, 'components/screen/src/main.tsx');
  const ambiguous = run(commit());
  assert.equal(ambiguous.exit, 2);
  assert.equal(ambiguous.report.candidates.react.length, 2);
  assert.match(ambiguous.report.gaps.join(' '), /Resolve react entry/);
});

test('type-only imports, unused imports, comments and shadowed calls do not identify a React entry', (t) => {
  const { write, commit, run } = fixture(t);
  write(
    'components/screen/src/main.tsx',
    `import {createRoot} from 'react-dom/client';
    import type {hydrateRoot} from 'react-dom/client';
    // createRoot(document.body);
    function helper(createRoot: Function) { createRoot(); }`
  );
  for (const ext of ['d.ts', 'd.mts', 'd.cts']) write('components/screen/src/ambient.' + ext, start);
  const { exit, report } = run(commit());
  assert.equal(exit, 2);
  assert.deepEqual(report.candidates.react, []);
  assert.match(report.gaps.join(' '), /0 candidate call sites/);
});

test('honors committed TypeScript root files, options and source syntax', (t) => {
  const { write, commit, run } = fixture(t);
  write('components/screen/src/main.tsx', start);
  write('components/screen/src/app.ts', 'export const page = 1;');
  const config = 'components/screen/tsconfig.json';
  for (const selectors of [{ files: ['src/app.ts'] }, { include: ['src'], exclude: ['src/main.tsx'] }]) {
    write(config, JSON.stringify(selectors));
    const { exit, report } = run(commit());
    assert.equal(exit, 2);
    assert.deepEqual(report.candidates.react, []);
  }
  write(config, '{"compilerOptions":{"jsx":{}}}');
  const invalid = run(commit());
  assert.equal(invalid.exit, 2);
  assert.match(invalid.report.gaps.join(' '), /jsx/);
  write(config, '{"include":["src/**/*.tsx"]}');
  assert.equal(run(commit()).exit, 0);
  write('components/screen/src/main.tsx', start + ' const broken = ;');
  const broken = run(commit());
  assert.equal(broken.exit, 2);
  assert.deepEqual(broken.report.candidates.react, []);
});

test('Astro can be the sole frontend or share the backend with a separate React app', (t) => {
  const { write, commit, run } = fixture(t);
  const dependency = { dependencies: { astro: '5.18.2' } };
  const lock = { packages: { 'node_modules/astro': { version: '5.18.2', integrity: 'sha512-fixture' } } };
  write('package-lock.json', JSON.stringify(lock));
  write('components/screen/package.json', JSON.stringify(dependency));
  write('components/screen/src/filter.ts', 'export const active = true;');
  assert.equal(run(commit()).exit, 2);
  function site(root) {
    write(root + '/package.json', JSON.stringify(dependency));
    write(root + '/tsconfig.json', '{"extends":"astro/tsconfigs/strict","include":["src/**/*"]}');
    write(
      root + '/astro.config.mjs',
      "import {defineConfig} from 'astro/config'; export default defineConfig({output:'static'});"
    );
    write(
      root + '/src/pages/index.astro',
      "---\nimport {read} from '../build'; import cover from '../images/cover.png'; read();\n---\n<h1>Books</h1><script>import {mount} from '../browser'; mount();</script>"
    );
    write(root + '/src/images/cover.png', Buffer.from([137, 80, 78, 71, 255]));
    write(
      root + '/src/build.ts',
      "import {books} from './generated/sdk.gen'; export function read(){ return books() }"
    );
    write(
      root + '/src/browser.ts',
      "import {books} from './generated/sdk.gen'; import {createClient} from './generated/client'; const client=createClient({baseUrl:window.location.origin}); export function mount(){ return books({client}) }"
    );
    write(root + '/src/generated/client.ts', 'export function createClient(config:object){return config}');
    write(root + '/src/generated/sdk.gen.ts', "export const books=(origin?: string)=>({url:'/v1/books'});");
  }
  site('components/screen');
  let result = run(commit());
  assert.equal(result.exit, 0, JSON.stringify(result.report.gaps));
  assert.equal(result.report.candidates.astro[0].file, 'components/screen/astro.config.mjs');
  assert.deepEqual(result.report.candidates.react, []);
  write('components/desk/package.json', '{}');
  write('components/desk/tsconfig.json', '{}');
  write('components/desk/src/main.tsx', start);
  result = run(commit());
  assert.equal(result.exit, 0);
  assert.equal(result.report.candidates.react.length, 1);
  site('components/another-site');
  result = run(commit());
  assert.equal(result.exit, 2);
  assert.equal(result.report.candidates.astro.length, 2);
});
