import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { root, history, commit, put, read, sha, json, check } from './history.mjs';

const temp = mkdtempSync(join(tmpdir(), 'harness-package-'));
const out = resolve(process.env.HARNESS_ARTIFACTS ?? join(root, 'artifacts'));
mkdirSync(out, { recursive: true });
const manifest = { packageSha256: '', node: process.version, runs: {} };
const npm = (cwd, args) => execFileSync('npm', args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const fresh = () => mkdtempSync(join(temp, 'history-'));
const order = 'modules/orders/public.ts',
  warehouse = 'modules/warehouse/public.ts';
const publicTypes =
  "import type {Label,Line as StockLine} from '../warehouse/public.ts';\nexport type Printed = [Label,StockLine];\n";
const direct =
  "import {reserve} from '../warehouse/public.ts';\nexport const directCall = () => reserve([],new Map());\n";
let binary;
function run(name, h, head, expected, { change = 'pilot', cwd = h.dir, reason, verify } = {}) {
  const { exit, report, stderr } = check(binary, cwd, h.base, head, change);
  json(out, name + '.json', report);
  put(out, name + '.stderr', stderr);
  assert.equal(
    exit,
    expected,
    name +
      ' ' +
      JSON.stringify(report.verdict) +
      ' ' +
      JSON.stringify(report.adapterResults.map((x) => x.unresolved))
  );
  if (reason) assert.match(JSON.stringify(report.verdict), reason, name);
  if (verify) verify(report);
  const normalized = {
    input: report.input,
    required: report.required,
    verdict: report.verdict,
    adapterResults: report.adapterResults,
    edges: report.evidence.graph?.edges,
    measurements: Object.values(report.evidence).flatMap((e) => e.measurements ?? [])
  };
  manifest.runs[name] = { base: h.base, head, exit, normalizedSha256: sha(normalized) };
  console.log(name, exit);
  return report;
}
function variant(h, file, source, label) {
  put(h.dir, file, source);
  const head = commit(h.dir, label);
  return head;
}
function measurement(report, metric = 'distinct-imported-contexts', scope = 'modules/orders') {
  return Object.values(report.evidence)
    .flatMap((e) => e.measurements ?? [])
    .find((m) => m.scope === scope && m.metric === metric);
}
function behavior(dir) {
  return spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'behavior.test.mjs'], {
    cwd: dir,
    encoding: 'utf8'
  });
}
try {
  const packed = JSON.parse(npm(root, ['pack', '--json', '--pack-destination', temp]));
  const tar = join(temp, packed[0].filename);
  manifest.packageSha256 = createHash('sha256').update(readFileSync(tar)).digest('hex');
  copyFileSync(tar, join(out, 'candidate.tgz'));
  const consumer = join(temp, 'consumer');
  mkdirSync(consumer);
  json(consumer, 'package.json', { name: 'consumer', private: true });
  npm(consumer, ['install', '--prefer-offline', '--ignore-scripts', '--no-audit', '--no-fund', tar]);
  binary = join(consumer, 'node_modules/.bin/architecture-harness');
  const h = history(fresh());
  const original = read(h.dir, order);
  function orders(name, prefix, exit, options) {
    return run(name, h, variant(h, order, prefix + original, name), exit, options);
  }
  const clean = run('clean', h, h.base, 0);
  assert.equal(behavior(h.dir).status, 0);
  orders('public-types', publicTypes, 0, {
    verify: (r) => assert.deepEqual(measurement(r).targetContexts, ['Warehouse'])
  });
  orders('public-type-reexport', "export type {Label} from '@warehouse/public';\n", 0);
  const violation = orders('violation', publicTypes + direct, 1, {
    reason: /business/,
    verify: (r) => assert.equal(measurement(r).value, 1)
  });
  put(h.dir, order, original);
  const dirty = run('dirty-subdirectory', h, violation.input.headCommit, 1, { cwd: join(h.dir, 'app') });
  assert.deepEqual(dirty.verdict, violation.verdict);
  run('committed-fix', h, commit(h.dir, 'fix direct call'), 0);
  orders(
    'erased-value',
    "import type {reserve} from '../warehouse/public.ts';\nexport type ForeignSignature=typeof reserve;\n",
    1,
    { reason: /business/ }
  );
  orders(
    'unknown-symbol',
    "import type {Nonexistent} from '../warehouse/public.ts';\nexport type T=Nonexistent;\n",
    2,
    { reason: /Unresolved public symbol/ }
  );
  orders(
    'namespace-public-type',
    "import type * as warehouse from '../warehouse/public.ts';\nexport type T=warehouse.Label;\n",
    0
  );
  for (const [name, names] of [
    ['first', 'reserve,Missing'],
    ['last', 'Missing,reserve']
  ])
    orders(
      'mixed-symbol-' + name,
      'import type {' + names + "} from '../warehouse/public.ts';\nexport type T=[typeof reserve,Missing];\n",
      2,
      {
        reason: /Unresolved public symbol/,
        verify: (r) => assert.ok(r.verdict.blocking.some((x) => x.includes('business')))
      }
    );
  const edgeKinds = violation.evidence.graph.edges
    .filter((e) => e.from === order && e.to === warehouse)
    .map((e) => e.kind);
  assert.deepEqual(edgeKinds, ['erased', 'runtime']);
  orders('retained-empty', "import {type Label} from '../warehouse/public.ts';\nexport type T=Label;\n", 1, {
    reason: /business/
  });
  const relaxed = history(fresh(), { configEdit: (c) => (c.compilerOptions.verbatimModuleSyntax = false) });
  for (const [name, imp] of [
    ['inline', 'import {type Label}'],
    ['clause', 'import type {Label}']
  ]) {
    run(
      'erase-' + name,
      relaxed,
      variant(
        relaxed,
        order,
        imp + " from '../warehouse/public.ts';\nexport type T=Label;\n" + original,
        'erasure ' + name
      ),
      0
    );
  }
  orders('private-alias', "import type {Label} from '@warehouse/private';\nexport type T=Label;\n", 1, {
    reason: /private/
  });
  orders('unresolved-alias', "import type {Label} from '@absent/public';\nexport type T=Label;\n", 2, {
    reason: /Unresolved import/
  });
  orders('incomplete', 'export const load=(path:string)=>import(path);\n', 2, { reason: /Computed/ });
  orders('mixed-incomplete', direct + 'export const load=(path:string)=>import(path);\n', 2, {
    reason: /Computed/,
    verify: (r) => assert.ok(r.verdict.blocking.some((x) => x.includes('business')))
  });
  const phase = history(fresh());
  const pair = variant(phase, 'modules/orders/types.ts', publicTypes, 'Orders source edge');
  run('first-type-leg', phase, pair, 0);
  const reverse = variant(
    phase,
    'modules/warehouse/types.ts',
    "export type {Line} from '../orders/public.ts';\n",
    'reciprocal contexts'
  );
  run('type-cycle', phase, reverse, 1, {
    reason: /cycle/,
    verify: (r) =>
      assert.match(
        JSON.stringify(r.adapterResults[0].findings),
        /modules\/orders\/types.ts.*modules\/warehouse\/types.ts/
      )
  });
  const isolated = [
    ['business-bootstrap', order, "import '../../app/bootstrap/orders.ts';", 'bootstrap'],
    [
      'bootstrap-private',
      'app/bootstrap/orders.ts',
      "import '../../modules/warehouse/private.ts';",
      'private'
    ],
    ['assembly-assembly', 'app/bootstrap/warehouse.ts', "import './orders.ts';", 'assembly'],
    ['entry-private', 'app/main.ts', "import '../modules/warehouse/private.ts';", 'private']
  ];
  for (const [name, file, prefix, code] of isolated) {
    const fixture = history(fresh());
    run(name, fixture, variant(fixture, file, prefix + '\n' + read(fixture.dir, file), name), 1, {
      reason: new RegExp(code)
    });
  }
  const layer = history(fresh(), {
    policyEdit: (p) => {
      p.layers = {
        inner: { roots: ['modules/orders'], permits: [] },
        outer: { roots: ['app', 'modules/warehouse'], permits: ['inner'] }
      };
    }
  });
  run('layer', layer, variant(layer, order, publicTypes + original, 'inner to outer'), 1, {
    reason: /layer/
  });
  const unmapped = history(fresh());
  run(
    'new-unmapped',
    unmapped,
    variant(unmapped, 'modules/payments/new.ts', 'export {};', 'unmapped production file'),
    2,
    { reason: /ambiguous context/ }
  );
  put(unmapped.dir, 'outside/public.ts', 'export interface Outside {}');
  run(
    'reachable-outside',
    unmapped,
    variant(
      unmapped,
      order,
      "export type {Outside} from '../../outside/public.ts';\n" + original,
      'reachable outside'
    ),
    2,
    { reason: /outside inventory/ }
  );
  const mutation = history(fresh());
  run(
    'semantic-mutation',
    mutation,
    variant(
      mutation,
      order,
      original.replace('reserveStock(items)', 'reserveStock(items.slice(0,1))'),
      'drop last item'
    ),
    0
  );
  const broken = behavior(mutation.dir);
  assert.equal(broken.status, 1);
  assert.match(broken.stdout, /not ok .*Orders forwards/);
  put(out, 'mutation.tap', broken.stdout);
  run('first-base', { ...h, base: h.origin }, h.base, 2, { reason: /adoption/ });
  run('invalid-input', { ...h, base: 'HEAD' }, h.base, 2, { reason: /commit ID/ });
  const cap = history(fresh(), { policyEdit: (p) => (p.required['OWN-01'] = ['write-ownership']) });
  run('unavailable', cap, cap.base, 2, { reason: /write-ownership/ });
  const edits = (p) => {
    const next = structuredClone(p);
    next.budgets[0].threshold = 0;
    return next;
  };
  const policy = history(fresh(), {
    decisions: (p, a) => ({
      deltas: [
        {
          ...a,
          change: 'approved-change',
          file: '.architecture/project.json',
          pointer: '/budgets/0/threshold',
          before: sha(p),
          after: sha(edits(p))
        }
      ]
    })
  });
  json(policy.dir, '.architecture/project.json', edits(policy.policy));
  const delta = variant(policy, order, publicTypes + original, 'change threshold');
  run('approved-delta', policy, delta, 0, {
    change: 'approved-change',
    verify: (r) => assert.equal(measurement(r).threshold, 0)
  });
  run('unapproved-delta', policy, delta, 1, {
    reason: /GOV-01/,
    verify: (r) => assert.equal(measurement(r).threshold, 1)
  });
  // The target maintainer records accepted amendments before the next feature baseline.
  const record = JSON.parse(read(policy.dir, '.architecture/adoption.json'));
  json(policy.dir, '.architecture/adoption.json', { ...record, origin: delta, deltas: [] });
  const adopted = commit(policy.dir, 'Adopt accepted amended inputs');
  run(
    'next-feature-after-adoption',
    { ...policy, base: adopted },
    variant(policy, 'notes.md', 'Later change', 'unrelated feature'),
    0,
    { verify: (r) => assert.equal(measurement(r).threshold, 0) }
  );
  const removed = history(fresh());
  rmSync(join(removed.dir, '.architecture'), { recursive: true });
  run('removed-policy-directory', removed, commit(removed.dir, 'remove entire binding'), 1, {
    verify: (r) => assert.ok(r.adapterResults.length && r.verdict.blocking.length >= 2)
  });
  const linked = history(fresh());
  put(linked.dir, 'docs/guide.md', 'fixture guide');
  symlinkSync('guide.md', join(linked.dir, 'docs/CONTRIBUTING.md'));
  run('unrelated-link', linked, commit(linked.dir, 'link two documentation files'), 0);
  const relaxation = history(fresh());
  const loosened = structuredClone(relaxation.policy);
  loosened.budgets = [];
  json(relaxation.dir, '.architecture/project.json', loosened);
  run('unapproved-relaxation', relaxation, commit(relaxation.dir, 'remove required budgets'), 1, {
    reason: /GOV-01/,
    verify: (r) => assert.ok(measurement(r))
  });
  const hard = history(fresh(), {
    policyEdit: (p) => {
      p.budgets[0] = { ...p.budgets[0], severity: 'error', decision: 'hard-limit', threshold: 0 };
    },
    decisions: (p, a) => ({
      hard: [{ id: 'hard-limit', binding: sha(p.budgets[0]) }],
      exceptions: [
        {
          ...a,
          id: 'once',
          rule: 'BUD-01',
          metric: p.budgets[0].metric,
          scope: p.budgets[0].scope,
          change: 'one-feature',
          binding: sha(p.budgets[0]),
          reason: 'synthetic control',
          duration: 'one-change'
        }
      ]
    })
  });
  const over = variant(hard, order, publicTypes + original, 'hard budget breach');
  run('exception', hard, over, 0, {
    change: 'one-feature',
    verify: (r) => assert.equal(measurement(r).exception, 'once')
  });
  run('expired-hard-limit', hard, over, 1, { reason: /BUD-01/ });
  const metric = 'max-function-cyclomatic-complexity';
  const complexity = history(fresh(), {
    policyEdit: (p) => {
      p.budgets = [{ scope: 'modules/orders/metric.ts', metric, threshold: 1, severity: 'warning' }];
    }
  });
  for (const [name, code, value] of [
    ['no-functions', 'export interface Empty {}', 0],
    ['equality', 'export const count=()=>1;', 1],
    ['warning', 'export const count=(b:boolean)=>b?1:0;', 2]
  ]) {
    run(name, complexity, variant(complexity, 'modules/orders/metric.ts', code, name), 0, {
      verify: (r) => {
        assert.equal(measurement(r, metric, 'modules/orders/metric.ts').value, value);
        assert.equal(r.verdict.warnings.length, value > 1 ? 1 : 0);
      }
    });
  }
  const self = history(fresh(), { self: true });
  run('self-check', self, self.base, 0);
  run(
    'self-violation',
    self,
    variant(
      self,
      'src/core/public.ts',
      read(self.dir, 'src/core/public.ts') + "\nimport '../profile/public.js';\n",
      'core imports profile'
    ),
    1,
    { reason: /direction/ }
  );
  json(out, 'manifest.json', manifest);
  console.log('Package SHA-256', manifest.packageSha256);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
