import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyPair } from './join.mjs';

const [directory, names] = process.argv.slice(2);
const out = resolve(directory),
  project = join(out, 'consumer');
const { base, states, layout } = JSON.parse(readFileSync(join(out, 'history.json')));
const runner = fileURLToPath(new URL('../delivery/nx/run.mjs', import.meta.url));
for (const name of names.split(',')) {
  const head = states[name],
    file = join(out, 'app-' + name + '.json');
  const result = spawnSync(
    process.execPath,
    [runner, '--project', project, '--base', base, '--head', head, '--report', file],
    { stdio: 'inherit' }
  );
  const app = JSON.parse(readFileSync(file));
  const tasks = app.tasks.map((t) => t.id.split(':')[1]);
  if (name === 'unknown') assert.equal(app.mode, 'full');
  if (name === 'style') {
    assert(tasks.includes('site-pages') && tasks.includes('site-types'));
    assert(!tasks.includes('contract') && !tasks.includes('postgres'));
  }
  if (name === 'api')
    assert(
      [
        'contract',
        'site-pages',
        'site-types',
        ...(layout === 'mixed' ? ['web-types', 'ui', 'web-build'] : [])
      ].every((t) => tasks.includes(t))
    );
  if (name === 'edition') assert(tasks.includes('site-pages'));
  if (name === 'policy') assert(app.policyMismatches.includes('project.json'));
  assert.equal(
    result.status,
    name === 'policy' ? 2 : 0,
    JSON.stringify(app.tasks.filter((t) => t.status === 'failed'))
  );
  if (['style', 'api'].includes(name) && !process.argv.includes('--application-only')) {
    const installed = JSON.parse(readFileSync(join(out, name + '.json')));
    const artifact = file + '.site';
    const joined = verifyPair(project, base, head, app, installed, artifact);
    assert.throws(() => verifyPair(project, base, states.unknown, app, installed, artifact), /mismatch/);
    assert.throws(
      () => verifyPair(project, base, head, { ...app, verdict: {} }, installed, artifact),
      /failed/
    );
    writeFileSync(join(out, 'joined-' + name + '.json'), JSON.stringify(joined, null, 2) + '\n');
  }
}
