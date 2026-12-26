import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { digest } from '../node_modules/architecture-harness/dist/core/public.js';
import { verifyInstallation } from '../node_modules/architecture-harness/dist/driver/installation.js';
import { report } from './report.mjs';

const root = import.meta.dirname;
const read = file => readFileSync(join(root, file));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const operation = 'Lending.issue';
const obligations = ['one', 'two'].map(key => ({
  id: operation + '/ada/' + key, kinds: ['source', 'execution', 'outcome']
}));
const revision = '03dbec6d50585a8bd01f811608983baa84efd5de';
const tree = 'f2e73585c55a6a5cea3bc763deda25ffcb088b32';
const policy = {
  brief: 'd3b8770821228def72cabd7b766e385b700fb673beb3d5f0ca9620389c6c7b18',
  decision: 'd9a13e27bb9a1586ab94adce3ac12bece63d62ca30ae9fb985cb39f41b18f0c0',
  design: 'deba49d439b592a3b0f430fac6e9869105495e49', operation, obligations
};
const input = { baseCommit: revision, headCommit: revision, baseTree: tree, headTree: tree,
  effectivePolicySha256: digest(policy), lockBlob: 'a165067946aa154c8d03f52b1a081181f4e2417b',
  profile: 'python-observation@1' };
const fixture = process.argv[2] ?? 'missing-fixture';
const plan = { input, change: 'add-python-library-profile', policy, obligations, operation, fixture,
  execution: randomUUID() };
const independent = [], failures = [];
let payload = null;
try {
  const choice = new Map([['positive','repeat'], ['violation','escape'], ['missing','repeat'],
    ['mixed','escape'], ['unsupported','repeat'], ['blind','blind'], ['baseline','baseline']]);
  const name = choice.get(fixture);
  if (!name || process.argv.length !== 3) throw Error('Expected a known observation fixture');
  const bytes = read('observation/' + name + '.json');
  const raw = JSON.parse(bytes);
  const stored = JSON.parse(read('observation/results.json'))[name];
  if (sha(bytes) !== stored.rawSha256 || raw.run !== stored.run || raw.variant !== name)
    throw Error('Original capture digest or identity mismatch');
  if (fixture === 'missing' || fixture === 'mixed') raw.client.events.splice(3, 1);
  Object.assign(plan, { run: raw.run, originalSha256: sha(bytes), rawSha256: digest(raw),
    sourceSha256: digest(raw.sources),
    // Independent replay inventory from the recorded fixture, never from the worker payload.
    inventorySha256: digest(stored.links.map(l => ({ ...l,
      obligation: [l.owner + '.' + l.operation, l.attempt.reader, l.attempt.key].join('/') }))) });
  // Independent of the child process and still available if the payload cannot be interpreted.
  const sessions = new Set(raw.server.filter(r => r.message.startsWith('connection authorized: user=borrower '))
    .map(r => r.session_id));
  if (sessions.size > 1) independent.push('multiple application sessions: ' + [...sessions].join(', '));
  const installed = verifyInstallation(read('../runner.json'));
  plan.tools = { node: process.version, runner: installed.installedSha256,
    worker: digest(readdirSync(join(root,'worker')).filter(f => f.endsWith('.py')).sort()
      .map(f => [f, sha(read('worker/' + f))])) };
  const child = spawnSync(join(root,'.venv/bin/python'), ['-B', '-E', '-s',
    join(root, 'worker/payload.py'), join(root,'first-loan.bundle')], {
    env: { PATH: process.env.PATH, GIT_NO_REPLACE_OBJECTS: '1' },
    input: JSON.stringify({ binding: plan, raw }), encoding: 'utf8', timeout: 30000
  });
  if (child.error || child.status !== 0) throw Error('Missing Python runtime or worker failure');
  payload = JSON.parse(child.stdout);
  if (fixture === 'unsupported') payload.version = 99;
} catch (error) {
  failures.push(error.message);
}
const output = report(plan, payload, independent, failures);
console.log(JSON.stringify(output));
process.exitCode = output.verdict.exit;
