import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './support/onboarding.mjs';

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
