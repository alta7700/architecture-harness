import assert from 'node:assert/strict';
import { git, run, write, base, commit } from './project.mjs';

write('src/library/app/bootstrap/server.py', 'raise Exception("dirty checkout")');
const early = 'dce6db45d26f9a5002d1888c6011805fdf2b3a87';
const report = run(base, early, 'onboard');
const { backend, adoption } = report.evidence;
assert.equal(adoption, null);
assert.equal(report.input.headTree, git('rev-parse', base + '^{tree}'));
assert.equal(report.input.baseTree, git('rev-parse', early + '^{tree}'));
assert.equal(report.verdict.incomplete.length, 2, JSON.stringify(report.verdict));
assert(report.verdict.incomplete.some(g => g.includes('adoption at base')));
assert(backend.diff.some(d => d.path.includes('src/library/shared/postgres.py')));
assert.equal(backend.proposed.variants.normal.status, 201);
assert.equal(backend.links.length,8);
for (const l of backend.links) {
  assert.equal(l.run,backend.plan.execution);
  assert(l.witness.split('/').reduce((obj,key) => obj[key],backend));
}
for (const v of Object.values(backend.contracts)) {
  assert.equal(v.client.exit,0);
  assert.deepEqual(v.client.stale,[]);
  assert.equal(v.routes[0].exercised,2);
}
assert(backend.proposed.variants.normal.executed.some(c => c.name === 'decide'));
assert.equal(backend.proposed.variants.normal.registered[0].operation, 'POST /loans');
console.log('unadopted 2', report.input.baseCommit, report.input.headCommit);
git('restore', 'src');
write('.architecture/adoption.json', JSON.stringify({ maintainer: 'candidate', reviewer: 'candidate' }));
write('.architecture/project.json', '{}');
const candidate = run(commit());
assert.equal(candidate.evidence.adoption, null);
assert.equal(candidate.verdict.blocking.length, 2);
assert.equal(candidate.verdict.incomplete.length, 2);
assert.equal(candidate.evidence.backend.head.observations.normal.response.status, 201);
assert(run('HEAD').verdict.incomplete.some(g => g.includes('full Git commit')));
console.log('candidate self-approval 2 with two blockers, symbolic revision 2');
